// Lecturas de negocio de los resultados de agentes. NUNCA llama al modelo ni encola nada: solo
// consulta lo ya registrado (ADR 0034). Los resultados vigentes los entrega orchestration.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { decryptJson } = require('../../shared/crypto/field-crypto');
const assistance = require('../assistance/assistance.service');
const consent = require('../identity-access/ai-consent.service');
const policies = require('../insurance-policies/policy.service');
const reader = require('./policy-reader.service');
const claims = require('../claims-tracking/claims.service');
const { openClaimRequirements, orientation, recordClaimRun } = require('./claim-orientation');
const { policyFallback } = require('./policy-fallback');
const jobs = require('./orchestration/agent-jobs.service');
const { canonicalKey } = require('./orchestration/input-hash');

const insight = (ctx, kind, subjectType, subjectId, subjectKey = '', payload, skipStale = false) =>
  jobs.view(ctx, { kind, subjectType, subjectId, subjectKey, payload, skipStale });

async function policyInsights(ctx, policyId, versionId) {
  const analysis = await reader.getAnalysis(ctx, policyId, versionId);
  const [coverage, exclusions] = await Promise.all([
    insight(ctx, 'coverage', 'policy_version', versionId),
    insight(ctx, 'exclusions', 'policy_version', versionId),
  ]);
  const fallback = await reader
    .loadPolicyFacts(ctx, policyId, versionId)
    .then(policyFallback)
    .catch(() => null);
  return {
    policyVersion: analysis.policyVersion,
    analysis: { status: analysis.status, confirmed: analysis.confirmed, errorCode: analysis.errorCode },
    coverage,
    exclusions,
    // Siempre presente si hay datos legibles: la pantalla lo usa cuando coverage/exclusions no traen `data`.
    fallback,
  };
}

// HU-33: los contactos se leen en el momento; no forman parte del resultado guardado ni llegan al modelo.
async function claimInsights(ctx, claimId, policyId) {
  const [documentCheck, guidance, contacts, orientationData] = await Promise.all([
    insight(ctx, 'document_check', 'claim', claimId),
    insight(ctx, 'claim_guidance', 'claim', claimId),
    policyId ? assistance.contactsForPolicy(ctx, policyId) : [],
    // Siempre disponible, también sin IA: la pantalla la usa cuando no hay resultado del agente.
    claims
      .get(ctx, claimId)
      .then((claim) => orientation(ctx, claim))
      .catch(() => null),
  ]);
  return { documentCheck, guidance, contacts, orientation: orientationData };
}

const financeInsights = (ctx, filters) =>
  insight(ctx, 'financial', 'finance_scope', null, canonicalKey(filters), { filters });

/** Últimas 5 estimaciones vigentes o históricas de la póliza (contenido descifrado solo para el titular). */
async function listCostEstimates(ctx, policyId) {
  ownerScope(ctx);
  await policies.getOwnPolicyReference(ctx, policyId); // ajeno -> 404
  const rows = await sequelize.query(
    `SELECT r.id, r.created_at, r.mode, i.result_encrypted
       FROM agent_results r JOIN ai_interactions i ON i.id = r.interaction_id
      WHERE r.user_id = :userId AND r.agent = 'cost_advisor' AND r.subject_type = 'policy'
        AND r.subject_id = :policyId AND i.result_encrypted IS NOT NULL
      ORDER BY r.created_at DESC LIMIT 5`,
    { replacements: { userId: ctx.userId, policyId }, type: QueryTypes.SELECT },
  );
  return rows.map((row) => {
    const calculation = row.result_encrypted ? (decryptJson(row.result_encrypted)?.calculation ?? null) : null;
    return {
      id: row.id,
      createdAt: row.created_at,
      amount: calculation?.amount ?? null,
      currency: calculation?.currency ?? null,
      mode: row.mode,
      calculation,
    };
  });
}

const MAX_CLAIMS_PER_LIST = 50;

const POLICY_READING_STATUS = {
  succeeded: 'ready',
  pending: 'queued',
  processing: 'queued',
  needs_review: 'waiting_user',
  failed: 'failed',
};

/** Origen de la lectura guardada; sin registro no se afirma que fue real ni simulada. */
const readingMode = (isSimulated) => (typeof isSimulated === 'boolean' ? (isSimulated ? 'simulated' : 'live') : null);

/** Estado de revisión por documento en una consulta agregada (sin modelo). */
async function documentInsights(ctx) {
  ownerScope(ctx);
  const replacements = { userId: ctx.userId };
  const [policyDocs, claimDocs] = await Promise.all([
    sequelize.query(
      `SELECT d.id AS document_id, pv.policy_id, pv.id AS version_id, j.status, j.updated_at,
              (SELECT a.is_simulated FROM ai_interactions a
                WHERE a.user_id = :userId AND a.agent = 'policy_reader' AND a.policy_version_id = pv.id
                  AND a.result_encrypted IS NOT NULL
                ORDER BY a.created_at DESC LIMIT 1) AS is_simulated
         FROM documents d
         JOIN policy_versions pv ON pv.document_id = d.id
         LEFT JOIN document_processing_jobs j ON j.document_id = d.id AND j.job_type = 'policy_reading'
        WHERE d.owner_user_id = :userId ORDER BY d.created_at DESC LIMIT 200`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT DISTINCT ON (td.document_id, t.id) td.document_id, t.id AS claim_id
         FROM claim_tracking_documents td JOIN claim_trackings t ON t.id = td.claim_tracking_id
        WHERE t.user_id = :userId ORDER BY td.document_id, t.id LIMIT 200`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ]);
  const items = policyDocs.map((row) => ({
    documentId: row.document_id,
    context: { type: 'policy', policyId: row.policy_id, versionId: row.version_id },
    status: row.status ? (POLICY_READING_STATUS[row.status] ?? 'not_started') : 'not_started',
    reviewedAt: row.status === 'succeeded' ? row.updated_at : null,
    mode: readingMode(row.is_simulated),
  }));
  const claimIds = [...new Set(claimDocs.map((row) => row.claim_id))].slice(0, MAX_CLAIMS_PER_LIST);
  const checks = new Map(
    await Promise.all(
      claimIds.map(async (id) => [id, await insight(ctx, 'document_check', 'claim', id, '', undefined, true)]),
    ),
  );
  for (const row of claimDocs) {
    const view = checks.get(row.claim_id);
    if (!view) continue;
    items.push({
      documentId: row.document_id,
      context: { type: 'claim', claimId: row.claim_id },
      status: view.status,
      reviewedAt: view.generatedAt ?? null,
      mode: view.mode ?? null,
    });
  }
  return items;
}

/** Una solicitud explícita sin consentimiento, cuota o IA disponible responde con el error de siempre. */
function assertAccepted(outcome) {
  if (outcome.queued > 0) return;
  const reasons = outcome.skipped ?? [];
  if (reasons.some((r) => r === 'CONSENT_REQUIRED' || r === 'CONSENT_REVOKED'))
    throw new AppError(403, 'AI_CONSENT_REQUIRED', 'Active el procesamiento con IA para solicitar este análisis');
  if (reasons.includes('QUOTA') || reasons.includes('AUTO_LIMIT'))
    throw new AppError(429, 'AI_QUOTA_EXCEEDED', 'Alcanzó el límite diario de consultas de IA');
  if (reasons.includes('AI_DISABLED') || reasons.includes('BUDGET'))
    throw new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
}

async function requestPolicyRefresh(ctx, policyId, versionId) {
  await policies.getOwnVersion(ctx, policyId, versionId); // ajeno -> 404
  await consent.assertGranted(ctx); // 403 AI_CONSENT_REQUIRED antes de encolar
  const analysis = await reader.getAnalysis(ctx, policyId, versionId);
  if (!analysis.confirmed)
    throw new AppError(409, 'ANALYSIS_NOT_READY', 'Confirme el análisis de la póliza antes de actualizar');
  assertAccepted(await jobs.emitSafely(ctx, 'insights_refresh_requested', { policyId, versionId }));
  const [coverage, exclusions] = await Promise.all([
    insight(ctx, 'coverage', 'policy_version', versionId),
    insight(ctx, 'exclusions', 'policy_version', versionId),
  ]);
  return { coverage, exclusions };
}

async function requestClaimRefresh(ctx, claimId, policyId) {
  await consent.assertGranted(ctx);
  await recordClaimRun(ctx, claimId).catch(() => {});
  assertAccepted(await jobs.emitSafely(ctx, 'claim_insights_refresh_requested', { claimId }));
  return claimInsights(ctx, claimId, policyId);
}

async function resolveVersion(ctx, policyId, versionId) {
  if (versionId) return (await policies.getOwnVersion(ctx, policyId, versionId)).versionId;
  const reference = await policies.getOwnPolicyReference(ctx, policyId);
  if (!reference.activeVersionId)
    throw new AppError(409, 'POLICY_VERSION_UNAVAILABLE', 'La póliza no tiene una versión vigente para consultar');
  return reference.activeVersionId;
}

async function estimateCost(ctx, policyId, input) {
  const versionId = await resolveVersion(ctx, policyId, input.versionId);
  await consent.assertGranted(ctx);
  const { views, cached } = await jobs.runInline(ctx, 'cost_estimate_requested', {
    policyId,
    versionId,
    estimate: { amount: input.amount, currency: input.currency, scenario: input.scenario },
  });
  return { estimate: views[0], cached };
}

async function requestFinanceInsights(ctx, filters) {
  await consent.assertGranted(ctx);
  const { views, cached } = await jobs.runInline(ctx, 'finance_insights_requested', { filters });
  return { filters, insights: views[0], cached };
}

module.exports = {
  claimInsights,
  claimRequirements: async (ctx) => {
    const list = await openClaimRequirements(ctx);
    return Promise.all(
      list.map(async (item) => ({
        ...item,
        documentCheck: await insight(ctx, 'document_check', 'claim', item.claimId, '', undefined, true),
      })),
    );
  },
  documentInsights,
  estimateCost,
  financeInsights,
  listCostEstimates,
  policyInsights,
  requestClaimRefresh,
  requestFinanceInsights,
  requestPolicyRefresh,
};
