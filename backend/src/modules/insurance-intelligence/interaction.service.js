// Barreras previas, historial y citas de los agentes (arquitectura §10.3). Se registra metadato
// técnico; el contenido va cifrado y los prompts nunca se guardan.
const { Op } = require('sequelize');
const { sequelize, AiInteraction, AiCitation } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { assertAvailable, decryptJson, encryptJson } = require('../../shared/crypto/field-crypto');
const consent = require('../identity-access/ai-consent.service');
const clauses = require('../insurance-policies/clause.service');
const provider = require('./deepseek.service');
const quota = require('./quota.service');

/**
 * Barreras previas a leer o enviar datos: rol, proveedor, cifrado, consentimiento y cuota.
 * Devuelve la generación de memoria vigente al iniciar, capturada ANTES de leer nada.
 */
async function assertCanRun(ctx) {
  ownerScope(ctx);
  if (provider.mode() === 'disabled') throw new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
  assertAvailable();
  const generation = await consent.memoryGeneration(ctx);
  await consent.assertGranted(ctx);
  await quota.assertAvailable(ctx);
  return generation;
}

async function record(ctx, entry, transaction) {
  const { citations = [], result, ...fields } = entry;
  const run = async (t) => {
    const row = await AiInteraction.create(
      { ...fields, userId: ctx.userId, resultEncrypted: result === undefined ? null : encryptJson(result) },
      { transaction: t },
    );
    for (const citation of citations) {
      await AiCitation.create(
        {
          aiInteractionId: row.id,
          extractedClauseId: citation.type === 'clause' ? citation.id : null,
          knowledgeArticleId: citation.type === 'knowledge' ? citation.id : null,
          sourceType: citation.type,
          sourceId: citation.id,
          quotedFragment: citation.quote.slice(0, 500),
        },
        { transaction: t },
      );
    }
    return row;
  };
  return transaction ? run(transaction) : sequelize.transaction(run);
}

// Rechazos propios previos a la llamada: quedan en el historial sin atribuirse al modelo.
const NOT_CALLED = new Set(['AI_BUDGET_EXHAUSTED', 'AI_BUSY']);
const readingMode = (row) =>
  row.promptVersion?.startsWith('deterministic-reader.') || row.promptVersion === 'sin-llamada'
    ? 'none'
    : row.isSimulated
      ? 'simulated'
      : 'live';

/** Un fallo queda en el historial sin atribuir al modelo lo que no llegó a salir. */
async function recordFailure(ctx, trace, error, latencyMs) {
  if (!(error instanceof AppError)) return;
  // Si el agente ya había llamado al modelo, el rechazo posterior no es «sin llamada».
  if (NOT_CALLED.has(error.code) && !error.agentRun?.state.decisions)
    await record(ctx, {
      ...trace,
      promptVersion: 'sin-llamada',
      isSimulated: false,
      status: 'provider_error',
      errorCode: error.code,
    });
  else if (error.status >= 500 || NOT_CALLED.has(error.code))
    await record(ctx, {
      isSimulated: provider.mode() === 'simulated',
      ...trace,
      ...(error.usage && { model: error.model, inputTokens: error.usage.input, outputTokens: error.usage.output }),
      latencyMs,
      status: 'provider_error',
      errorCode: error.code,
    });
}

async function findLatestResult(ctx, agent, policyVersionId, { status } = {}) {
  // Sin versión, el filtro `IS NULL` traería análisis contractuales de otras pólizas del titular.
  if (!policyVersionId) return null;
  const row = await AiInteraction.findOne({
    where: {
      ...ownerScope(ctx),
      agent,
      policyVersionId,
      resultEncrypted: { [Op.ne]: null },
      // Una explicación en lenguaje sencillo no es una lectura: no sustituye al análisis vigente.
      promptVersion: { [Op.ne]: 'policy-explanation.v1' },
      ...(status && { status }),
    },
    order: [['createdAt', 'DESC']],
  });
  return row ? { row, result: decryptJson(row.resultEncrypted) } : null;
}

async function list(ctx) {
  const rows = await AiInteraction.findAll({
    where: ownerScope(ctx),
    attributes: ['id', 'agent', 'status', 'isSimulated', 'model', 'promptVersion', 'createdAt'],
    order: [['createdAt', 'DESC']],
    limit: 50,
  });
  return rows.map((row) => ({
    id: row.id,
    agent: row.agent,
    status: row.status,
    mode: readingMode(row),
    model: row.model ?? null,
    promptVersion: row.promptVersion,
    createdAt: row.createdAt,
  }));
}

async function exportOwn(ctx) {
  const rows = await AiInteraction.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] });
  const citations = rows.length
    ? await AiCitation.findAll({
        where: { aiInteractionId: rows.map((row) => row.id) },
        attributes: ['aiInteractionId', 'extractedClauseId', 'knowledgeArticleId', 'quotedFragment'],
        order: [['createdAt', 'ASC']],
      })
    : [];
  // Citas históricas: la cláusula citada puede haber sido sustituida por un reanálisis (ADR 0033).
  const described = await clauses.describeOwn(
    ctx,
    citations.map((citation) => citation.extractedClauseId),
  );
  const byInteraction = new Map();
  for (const citation of citations) {
    const items = byInteraction.get(citation.aiInteractionId) ?? [];
    items.push({
      extractedClauseId: citation.extractedClauseId,
      clause: described.get(citation.extractedClauseId) ?? null,
      knowledgeArticleId: citation.knowledgeArticleId,
      quote: citation.quotedFragment,
    });
    byInteraction.set(citation.aiInteractionId, items);
  }
  return rows.map((row) => ({
    id: row.id,
    agent: row.agent,
    policyId: row.policyId,
    policyVersionId: row.policyVersionId,
    promptVersion: row.promptVersion,
    status: row.status,
    mode: readingMode(row),
    result: row.resultEncrypted ? decryptJson(row.resultEncrypted) : null,
    citations: byInteraction.get(row.id) ?? [],
    createdAt: row.createdAt,
  }));
}

module.exports = { assertCanRun, exportOwn, findLatestResult, list, record, recordFailure };

/** RF-17: borra resultados de IA, citas (cascada) y cupo del titular. */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    'DELETE FROM ai_interactions WHERE user_id = :userId',
    'DELETE FROM ai_quota_usage WHERE user_id = :userId',
  ]) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
