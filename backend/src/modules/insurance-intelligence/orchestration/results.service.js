// Único lector y escritor de `agent_results` (ADR 0034 §7). Es un índice: el contenido cifrado y las
// citas siguen en `ai_interactions` / `ai_citations`. Aquí se transforma lo guardado en `InsightView`.
const { QueryTypes } = require('sequelize');
const { sequelize, AiInteraction } = require('../../../database/models');
const { decryptJson } = require('../../../shared/crypto/field-crypto');
const answers = require('../answer.service');
const advisor = require('../advisor.service');

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

const select = (sql, replacements, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

const CAMEL = (key) => key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
const toResult = (row) => (row ? Object.fromEntries(Object.entries(row).map(([k, v]) => [CAMEL(k), v])) : null);

/** Clave funcional que ve el cliente -> agente interno. El cliente nunca recibe el id del agente. */
const KIND_AGENT = Object.freeze({
  coverage: 'coverage_ai',
  exclusions: 'exclusion_ai',
  document_check: 'document_check',
  claim_guidance: 'claim_assistant',
  financial: 'financial_insights',
  cost: 'cost_advisor',
});

/**
 * Registra el resultado nuevo y sustituye al vigente (nunca se borra: las citas anteriores siguen
 * resolviendo). `fields`: { status, mode, resultKey, inputHash }. Todo en una transacción (la del
 * llamador si se pasa `outer`, para cerrar el trabajo en el mismo commit).
 *
 * CERCO (fencing): solo escribe si `job` sigue 'running' con SU token de arrendamiento. Si el
 * arrendamiento venció y otro trabajador recuperó el trabajo, no escribe nada y devuelve null: el
 * resultado del trabajador desplazado se descarta y nunca queda como vigente.
 * @returns {Promise<object|null>} el resultado nuevo, o null si el trabajo fue desplazado
 */
async function saveResult(ctx, job, interactionId, { status, mode, resultKey = 'current', inputHash }, outer) {
  const scope = {
    userId: ctx.userId,
    agent: job.agent,
    subjectType: job.subjectType,
    subjectId: job.subjectId ?? null,
    subjectKey: job.subjectKey ?? '',
    resultKey,
  };
  const write = async (transaction) => {
    // Bloquea la fila del trabajo: una recuperación/reclamo concurrente espera a este commit.
    const held = await select(
      "SELECT id FROM agent_jobs WHERE id = :jobId AND status = 'running' AND lease_token = CAST(:leaseToken AS uuid) FOR UPDATE",
      { jobId: job.id, leaseToken: job.leaseToken ?? null },
      transaction,
    );
    if (held.length === 0) return null;
    // Serializa los guardados del mismo sujeto: el índice único parcial nunca ve dos vigentes.
    await select(
      "SELECT pg_advisory_xact_lock(hashtextextended('agent-result:' || :lock, 0))",
      {
        lock: [scope.userId, scope.agent, scope.subjectType, scope.subjectId ?? '', scope.subjectKey, resultKey].join(
          ':',
        ),
      },
      transaction,
    );
    await select(
      `UPDATE agent_results SET superseded_at = now()
       WHERE user_id = :userId AND agent = :agent AND subject_type = :subjectType
         AND coalesce(subject_id, CAST(:zero AS uuid)) = coalesce(CAST(:subjectId AS uuid), CAST(:zero AS uuid))
         AND subject_key = :subjectKey AND result_key = :resultKey AND superseded_at IS NULL
       RETURNING id`,
      { ...scope, zero: ZERO_UUID },
      transaction,
    );
    const [row] = await select(
      `INSERT INTO agent_results (user_id, agent, subject_type, subject_id, subject_key, result_key, policy_id,
         policy_version_id, interaction_id, job_id, agent_version, input_hash, status, mode)
       VALUES (:userId, :agent, :subjectType, CAST(:subjectId AS uuid), :subjectKey, :resultKey,
         CAST(:policyId AS uuid), CAST(:policyVersionId AS uuid), :interactionId, :jobId, :agentVersion, :inputHash,
         :status, :mode)
       RETURNING *`,
      {
        ...scope,
        policyId: job.policyId ?? null,
        policyVersionId: job.policyVersionId ?? null,
        interactionId,
        jobId: job.id,
        agentVersion: job.agentVersion,
        inputHash,
        status,
        mode,
      },
      transaction,
    );
    return toResult(row);
  };
  return outer ? write(outer) : sequelize.transaction(write);
}

/** Resultado vigente de un sujeto (o null). */
async function current(ctx, { agent, subjectType, subjectId = null, subjectKey = '', resultKey = 'current' }) {
  const [row] = await select(
    `SELECT * FROM agent_results
     WHERE user_id = :userId AND agent = :agent AND subject_type = :subjectType
       AND coalesce(subject_id, CAST(:zero AS uuid)) = coalesce(CAST(:subjectId AS uuid), CAST(:zero AS uuid))
       AND subject_key = :subjectKey AND result_key = :resultKey AND superseded_at IS NULL`,
    { userId: ctx.userId, agent, subjectType, subjectId, subjectKey, resultKey, zero: ZERO_UUID },
  );
  return toResult(row);
}

/** Resultados vigentes de un sujeto para varios agentes (sin descifrar nada). */
async function latest(ctx, { subjectType, subjectId = null, subjectKey = '' }, agents) {
  const rows = await select(
    `SELECT * FROM agent_results
     WHERE user_id = :userId AND subject_type = :subjectType AND agent = ANY(CAST(:agents AS text[]))
       AND coalesce(subject_id, CAST(:zero AS uuid)) = coalesce(CAST(:subjectId AS uuid), CAST(:zero AS uuid))
       AND subject_key = :subjectKey AND superseded_at IS NULL ORDER BY created_at DESC`,
    { userId: ctx.userId, subjectType, subjectId, subjectKey, agents: `{${agents.join(',')}}`, zero: ZERO_UUID },
  );
  return rows.map(toResult);
}

/** Contenido guardado del resultado (descifrado solo para su titular). */
async function readStored(ctx, result) {
  const row = await AiInteraction.findOne({
    where: { id: result.interactionId, userId: ctx.userId },
    attributes: ['id', 'resultEncrypted'],
  });
  return row?.resultEncrypted ? decryptJson(row.resultEncrypted) : null;
}

/** Orientación determinista a partir de los datos del trámite; la fecha nunca la inventa el modelo. */
function claimNextSteps(claim) {
  if (!claim) return [];
  const steps = (claim.requirements ?? [])
    .filter((item) => !item.fulfilled)
    .slice(0, 4)
    .map((item) => ({ text: `Reúna o confirme: ${item.title}`, referenceDate: null }));
  if (claim.nextDeadline)
    steps.push({
      text: 'Tenga presente la fecha límite registrada en su trámite.',
      referenceDate: String(claim.nextDeadline).slice(0, 10),
    });
  return steps;
}

const withNote = (item, notes) => {
  const found = notes.find((note) => note.citations?.some((c) => c.id === item.requirementClauseId));
  return {
    requirementId: item.requirementClauseId,
    label: item.title,
    note: found?.statement,
    citations: found?.citations ?? [],
  };
};

/** Contenido guardado -> `T` del InsightView de cada `kind`. */
function toData(kind, stored, { claim } = {}) {
  if (!stored) return null;
  if (kind === 'coverage' || kind === 'exclusions')
    return {
      points: stored.points ?? [],
      notFound: stored.notFound ?? [],
      needsConfirmation: stored.needsConfirmation ?? [],
      disclaimer: answers.DISCLAIMER,
    };
  if (kind === 'claim_guidance')
    return {
      points: stored.points ?? [],
      nextSteps: claimNextSteps(claim),
      needsConfirmation: stored.needsConfirmation ?? [],
      disclaimer: answers.DISCLAIMER,
    };
  if (kind === 'document_check') {
    const notes = stored.notes ?? [];
    const items = [
      ...(stored.provided ?? []).map((item) => [item, 'present']),
      ...(stored.missing ?? []).map((item) => [item, 'missing']),
    ]
      .sort(([a], [b]) => (a.pageNumber ?? 0) - (b.pageNumber ?? 0))
      .map(([item, status]) => {
        const { note, ...rest } = withNote(item, notes);
        return { ...rest, status, ...(note && { note }) };
      });
    return { items, missingCount: (stored.missing ?? []).length, disclaimer: advisor.CHECK_DISCLAIMER };
  }
  if (kind === 'financial')
    return {
      summary: stored.summary ?? '',
      observations: stored.observations ?? [],
      metrics: stored.metrics ?? null,
      filters: stored.filters ?? {},
      disclaimer: advisor.INSIGHTS_DISCLAIMER,
    };
  if (kind === 'cost')
    return {
      calculation: stored.calculation ?? null,
      scenario: stored.scenario ?? null,
      explanation: stored.explanation ?? null,
      ...(stored.missingParameters && { missingParameters: stored.missingParameters }),
      disclaimer: advisor.COST_DISCLAIMER,
    };
  return null;
}

// La lectura vive en agent-jobs.service (necesita los manejadores para calcular `stale`); estos
// alias cumplen el contrato publicado sin crear una dependencia circular al cargar el módulo.
const jobs = () => require('./agent-jobs.service');
const view = (...args) => jobs().view(...args);
const views = (...args) => jobs().views(...args);

module.exports = {
  KIND_AGENT,
  claimNextSteps,
  current,
  latest,
  readStored,
  saveResult,
  toData,
  toResult,
  view,
  views,
};
