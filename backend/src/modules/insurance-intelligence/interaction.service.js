// Ejecución común de agentes (arquitectura §10.3): cuota, proveedor, Zod y trazabilidad.
// Se registra metadato técnico; el contenido va cifrado y los prompts nunca se guardan.
const { Op } = require('sequelize');
const { sequelize, AiInteraction, AiCitation } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { assertAvailable, decryptJson, encryptJson } = require('../../shared/crypto/field-crypto');
const consent = require('../identity-access/ai-consent.service');
const provider = require('./deepseek.service');
const quota = require('./quota.service');
const { PROMPTS, buildPrompt } = require('./prompts');
const { OUTPUT_SCHEMAS } = require('./agent-schemas');

/** Barreras previas a leer o enviar datos: rol, proveedor, cifrado, consentimiento y cuota. */
async function assertCanRun(ctx) {
  ownerScope(ctx);
  if (provider.mode() === 'disabled') throw new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
  assertAvailable();
  await consent.assertGranted(ctx);
  await quota.assertAvailable(ctx);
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

/**
 * Llama al proveedor y valida el contrato. Registra los fallos y devuelve los metadatos
 * (`trace`) para que el agente registre el resultado ya validado.
 */
async function invoke(ctx, agent, { sections, simulationInput, policyId = null, policyVersionId = null }) {
  const trace = {
    agent,
    policyId,
    policyVersionId,
    promptVersion: PROMPTS[agent].version,
    isSimulated: provider.mode() === 'simulated',
  };
  const started = Date.now();
  try {
    const reply = await provider.completeJson({
      agent,
      ...buildPrompt(agent, sections),
      schema: OUTPUT_SCHEMAS[agent],
      simulationInput,
      // El cupo se consume de forma atómica solo cuando de verdad se va a llamar.
      beforeCall: () => quota.consume(ctx),
    });
    Object.assign(trace, {
      isSimulated: reply.mode === 'simulated',
      model: reply.model,
      inputTokens: reply.usage.input,
      outputTokens: reply.usage.output,
      latencyMs: Date.now() - started,
    });
    // Segunda barrera: nada sin contrato válido llega al agente.
    const parsed = OUTPUT_SCHEMAS[agent].safeParse(reply.data);
    if (!parsed.success) throw new AppError(502, 'AI_INVALID_RESPONSE', 'La respuesta de la IA no fue válida');
    return { output: parsed.data, trace };
  } catch (error) {
    if (error instanceof AppError && NOT_CALLED.has(error.code))
      await record(ctx, {
        ...trace,
        promptVersion: 'sin-llamada',
        isSimulated: false,
        status: 'provider_error',
        errorCode: error.code,
      });
    else if (error instanceof AppError && error.status >= 500)
      await record(ctx, {
        ...trace,
        ...(error.usage && { model: error.model, inputTokens: error.usage.input, outputTokens: error.usage.output }),
        latencyMs: Date.now() - started,
        status: 'provider_error',
        errorCode: error.code,
      });
    throw error;
  }
}

async function findLatestResult(ctx, agent, policyVersionId) {
  const row = await AiInteraction.findOne({
    where: { ...ownerScope(ctx), agent, policyVersionId, resultEncrypted: { [Op.ne]: null } },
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
    mode: row.promptVersion === 'sin-llamada' ? 'none' : row.isSimulated ? 'simulated' : 'live',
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
  const byInteraction = new Map();
  for (const citation of citations) {
    const items = byInteraction.get(citation.aiInteractionId) ?? [];
    items.push({
      extractedClauseId: citation.extractedClauseId,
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
    mode: row.promptVersion === 'sin-llamada' ? 'none' : row.isSimulated ? 'simulated' : 'live',
    result: row.resultEncrypted ? decryptJson(row.resultEncrypted) : null,
    citations: byInteraction.get(row.id) ?? [],
    createdAt: row.createdAt,
  }));
}

module.exports = { assertCanRun, exportOwn, findLatestResult, invoke, list, record };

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
