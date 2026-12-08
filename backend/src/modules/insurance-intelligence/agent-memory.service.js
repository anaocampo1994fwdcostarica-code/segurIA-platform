// Memoria persistente de los agentes (ADR 0032): episódica y de preferencias, más la traza
// técnica de cada ejecución. Aislada por titular, agente y recurso; cifrada; con expiración e
// invalidación. La memoria es CONTEXTO, nunca evidencia: lo citable se relee de la fuente viva.
const { createHash } = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, AgentMemory, AgentRun } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { decryptJson, encryptJson } = require('../../shared/crypto/field-crypto');
const consent = require('../identity-access/ai-consent.service');

const TTL_DAYS = 90;
const MAX_PER_AGENT = 40;
const RECALL_LIMIT = 4;

// Memoria compartida solo donde hay necesidad funcional: el orquestador continúa lo que sus
// especialistas respondieron. Nadie más lee memoria ajena a su agente.
const READABLE = Object.freeze({
  seguro_chat: ['seguro_chat', 'coverage_ai', 'exclusion_ai', 'cost_advisor', 'claim_assistant'],
  coverage_ai: ['coverage_ai'],
  exclusion_ai: ['exclusion_ai'],
  claim_assistant: ['claim_assistant'],
  cost_advisor: ['cost_advisor'],
  document_check: ['document_check'],
  financial_insights: ['financial_insights'],
  policy_reader: ['policy_reader'],
});

/** Huella de las fuentes: si cambian los datos originales, el recuerdo deja de valer. */
const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function recordRun(run, stopReason, errorCode = null) {
  await AgentRun.create({
    id: run.id,
    userId: run.ctx.userId,
    parentRunId: run.parentRunId,
    agent: run.agent.id,
    policyId: run.scope.version?.policyId ?? null,
    policyVersionId: run.scope.version?.versionId ?? null,
    stopReason,
    errorCode: errorCode ? String(errorCode).slice(0, 40) : null,
    promptVersion: run.agent.version,
    isSimulated: run.mode === 'simulated',
    model: run.model,
    decisions: run.state.decisions,
    toolCalls: run.state.toolCalls,
    steps: run.steps,
    inputTokens: run.usage.input,
    outputTokens: run.usage.output,
    latencyMs: Date.now() - run.startedAt,
  });
}

/**
 * Guarda un episodio. Bloquea la fila del titular y vuelve a exigir consentimiento para que una
 * ejecución en vuelo no recree memoria después de una revocación o una baja.
 */
async function remember(ctx, agent, { scope = {}, content, source, type = 'episodic', runId = null }) {
  const owner = ownerScope(ctx);
  const resource = {
    policyId: scope.version?.policyId ?? null,
    policyVersionId: scope.version?.versionId ?? null,
    claimTrackingId: agent === 'claim_assistant' ? (scope.claimId ?? null) : null,
  };
  await sequelize.transaction(async (transaction) => {
    await consent.lockOwner(ctx, transaction);
    if (!(await consent.getStatus(ctx, transaction)).granted) return;
    // Un mismo hallazgo sobre las mismas fuentes se actualiza, no se acumula.
    await AgentMemory.destroy({
      where: { ...owner, agent, memoryType: type, ...resource, sourceFingerprint: fingerprint(source) },
      transaction,
    });
    await AgentMemory.destroy({ where: { ...owner, expiresAt: { [Op.lt]: new Date() } }, transaction });
    await AgentMemory.create(
      {
        ...owner,
        agent,
        memoryType: type,
        ...resource,
        conversationId: scope.conversationId ?? null,
        runId,
        contentEncrypted: encryptJson(content),
        sourceFingerprint: fingerprint(source),
        expiresAt: new Date(Date.now() + TTL_DAYS * 86_400_000),
        invalidatedAt: null,
      },
      { transaction },
    );
    const rows = await AgentMemory.findAll({
      where: { ...owner, agent },
      attributes: ['id'],
      order: [['createdAt', 'DESC']],
      transaction,
    });
    const surplus = rows.slice(MAX_PER_AGENT).map((row) => row.id);
    if (surplus.length) await AgentMemory.destroy({ where: { id: surplus }, transaction });
  });
}

/**
 * Episodios vigentes del titular para este agente y ESTE recurso. `validate` comprueba contra
 * las fuentes actuales; el que ya no corresponde se marca invalidado y no se devuelve.
 */
async function recall(ctx, agent, scope, { validate, matches, type = 'episodic', limit = RECALL_LIMIT } = {}) {
  const rows = await AgentMemory.findAll({
    where: {
      ...ownerScope(ctx),
      agent: READABLE[agent] ?? [agent],
      memoryType: type,
      policyVersionId: scope.version?.versionId ?? null,
      ...(agent === 'claim_assistant' && { claimTrackingId: scope.claimId ?? null }),
      invalidatedAt: null,
      expiresAt: { [Op.gte]: new Date() },
    },
    order: [['createdAt', 'DESC']],
    limit: limit * 2,
  });
  const found = [];
  for (const row of rows) {
    if (found.length >= limit) break;
    const content = decryptJson(row.contentEncrypted);
    // «No aplica a esta consulta» no invalida; «las fuentes cambiaron», sí.
    if (matches && !matches(content, row)) continue;
    // La orientación de una reclamación solo se recupera dentro de esa misma reclamación.
    if (row.agent === 'claim_assistant' && row.claimTrackingId !== (scope.claimId ?? null)) continue;
    if (validate) {
      let source;
      try {
        source = await validate(content, row);
      } catch (error) {
        // Fuente inexistente: se invalida. Fallo transitorio: se omite sin tocarlo.
        if (error.status !== 404) continue;
        source = null;
      }
      if (source === null || fingerprint(source) !== row.sourceFingerprint) {
        await row.update({ invalidatedAt: new Date() });
        continue;
      }
    }
    found.push({ agent: row.agent, createdAt: row.createdAt, content });
  }
  return found;
}

const serialize = (row) => ({
  id: row.id,
  agent: row.agent,
  type: row.memoryType,
  policyId: row.policyId,
  policyVersionId: row.policyVersionId,
  claimTrackingId: row.claimTrackingId,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  valid: !row.invalidatedAt && row.expiresAt > new Date(),
  content: decryptJson(row.contentEncrypted),
});

async function listOwn(ctx) {
  const rows = await AgentMemory.findAll({ where: ownerScope(ctx), order: [['createdAt', 'DESC']], limit: 200 });
  return rows.map(serialize);
}

/** Un recuerdo ajeno o inexistente responde 404 (no revela existencia). */
async function removeOwn(ctx, id) {
  if (!(await AgentMemory.destroy({ where: { id, ...ownerScope(ctx) } })))
    throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
}

/** A petición del titular: serializado con las escrituras en curso. */
async function forgetOwn(ctx) {
  await sequelize.transaction(async (transaction) => {
    await consent.lockOwner(ctx, transaction);
    await AgentMemory.destroy({ where: ownerScope(ctx), transaction });
  });
}

/** Borra toda la memoria propia (al revocar el consentimiento de IA). */
async function forget(userId, transaction) {
  await AgentMemory.destroy({ where: { userId }, transaction });
}

async function forgetConversation(ctx, conversationId, transaction) {
  await AgentMemory.destroy({ where: { ...ownerScope(ctx), conversationId }, transaction });
}

async function exportOwn(ctx) {
  const [memories, runs] = await Promise.all([
    AgentMemory.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] }),
    AgentRun.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] }),
  ]);
  return {
    memories: memories.map(serialize),
    runs: runs.map((row) => ({
      id: row.id,
      parentRunId: row.parentRunId,
      agent: row.agent,
      stopReason: row.stopReason,
      mode: row.isSimulated ? 'simulated' : 'live',
      steps: row.steps,
      createdAt: row.createdAt,
    })),
  };
}

/** RF-17: baja de cuenta. */
async function eraseOwn(userId, transaction) {
  await AgentMemory.destroy({ where: { userId }, transaction });
  await AgentRun.destroy({ where: { userId }, transaction });
}

module.exports = {
  eraseOwn,
  exportOwn,
  fingerprint,
  forget,
  forgetConversation,
  forgetOwn,
  listOwn,
  recall,
  recordRun,
  remember,
  removeOwn,
};
