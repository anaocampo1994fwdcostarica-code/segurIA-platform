// Memoria persistente de los agentes (ADR 0032): episódica, más la traza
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
    promptVersion: run.mode === 'none' ? 'sin-llamada' : run.agent.version,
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
 * Guarda un episodio. Con la fila del titular bloqueada exige que su generación de memoria siga
 * siendo la capturada al iniciar la ejecución (nada se borró entretanto) y que el consentimiento
 * siga vigente. Sin generación capturada no se escribe. La baja de cuenta la impide un trigger.
 */
async function remember(ctx, agent, { scope = {}, content, source, runId = null }) {
  const type = 'episodic';
  const owner = ownerScope(ctx);
  const resource = {
    policyId: scope.version?.policyId ?? null,
    policyVersionId: scope.version?.versionId ?? null,
    claimTrackingId: agent === 'claim_assistant' ? (scope.claimId ?? null) : null,
  };
  await sequelize.transaction(async (transaction) => {
    const generation = await consent.lockOwner(ctx, transaction);
    if (!Number.isInteger(scope.memoryGeneration) || scope.memoryGeneration !== generation) return;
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
async function recall(ctx, agent, scope, { validate, matches, limit = RECALL_LIMIT } = {}) {
  const rows = await AgentMemory.findAll({
    where: {
      ...ownerScope(ctx),
      agent: READABLE[agent] ?? [agent],
      memoryType: 'episodic',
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

// Todo borrado pedido por el titular sube la generación en la misma transacción: ninguna
// ejecución iniciada antes puede recrear lo borrado, tampoco desde otro proceso.

/** Un recuerdo ajeno o inexistente responde 404 (no revela existencia) y no cambia nada. */
async function removeOwn(ctx, id) {
  await sequelize.transaction(async (transaction) => {
    await consent.lockOwner(ctx, transaction);
    if (!(await AgentMemory.destroy({ where: { id, ...ownerScope(ctx) }, transaction })))
      throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
    await consent.bumpMemoryGeneration(ctx.userId, transaction);
  });
}

async function forgetOwn(ctx) {
  await sequelize.transaction(async (transaction) => {
    await consent.lockOwner(ctx, transaction);
    await consent.bumpMemoryGeneration(ctx.userId, transaction);
    await AgentMemory.destroy({ where: ownerScope(ctx), transaction });
  });
}

/** Borra toda la memoria propia (al revocar el consentimiento de IA, con el titular bloqueado). */
async function forget(userId, transaction) {
  await consent.bumpMemoryGeneration(userId, transaction);
  await AgentMemory.destroy({ where: { userId }, transaction });
}

/** Invalida los recuerdos que dependen de una versión cuyas cláusulas se reemplazaron (ADR 0033). */
async function invalidateForVersion(ctx, policyVersionId, transaction) {
  await AgentMemory.update(
    { invalidatedAt: new Date() },
    { where: { ...ownerScope(ctx), policyVersionId, invalidatedAt: null }, transaction },
  );
}

/** Una fuente contractual nueva puede cambiar cualquier respuesta de la póliza, incluso otra versión. */
async function invalidateForPolicy(ctx, policyId, transaction) {
  await consent.lockOwner(ctx, transaction);
  await consent.bumpMemoryGeneration(ctx.userId, transaction);
  await AgentMemory.update(
    { invalidatedAt: new Date() },
    { where: { ...ownerScope(ctx), policyId, invalidatedAt: null }, transaction },
  );
}

async function forgetConversation(ctx, conversationId, transaction) {
  await consent.lockOwner(ctx, transaction);
  await consent.bumpMemoryGeneration(ctx.userId, transaction);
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
      mode: row.promptVersion === 'sin-llamada' ? 'none' : row.isSimulated ? 'simulated' : 'live',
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
  invalidateForVersion,
  invalidateForPolicy,
  listOwn,
  recall,
  recordRun,
  remember,
  removeOwn,
};
