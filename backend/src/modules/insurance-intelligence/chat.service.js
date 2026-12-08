// SeguroChat: orquesta la consulta. La selección de agente es determinista (palabras clave) y
// hay una sola llamada al modelo, sin herramientas ni bucle de razonamiento (ADR 0022).
const { sequelize, AiCitation, AiInteraction, ChatConversation, ChatMessage } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { decryptJson, encryptJson } = require('../../shared/crypto/field-crypto');
const policies = require('../insurance-policies/policy.service');
const interactions = require('./interaction.service');
const { answerQuestion } = require('./answer.service');
const { redact, stripAccents } = require('./text-safety');
const claims = require('../claims-tracking/claims.service');
const answers = require('./answer.service');

const MAX_MESSAGES = 60;
const MAX_CONVERSATIONS = 30;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

const ROUTES = [
  {
    route: 'claim_assistant',
    pattern:
      /como sigo mi reembols|seguimiento (de(l)? )?(tramite|reembols)|estado (del )?(tramite|reembols)|estado de mi (reclam|indemniz)/,
    types: ['requirement', 'waiting_period'],
  },
  {
    route: 'exclusion_ai',
    pattern: /exclu|no cubre|no esta cubiert|no incluye|excepcion/,
    types: ['exclusion', 'limit', 'waiting_period'],
  },
  {
    route: 'cost_advisor',
    pattern: /deducible|copago|cuanto|costo|precio|monto|pagar|limite|tope/,
    types: ['deductible', 'copay', 'limit', 'coverage'],
    hint: 'Para estimar un monto use CostAdvisor en la sección Agentes IA: el chat no calcula.',
  },
  {
    route: 'document_check',
    pattern: /requisito|documento|presentar|adjuntar|tramite|reembolso/,
    types: ['requirement', 'waiting_period'],
    hint: 'Para revisar faltantes use DocumentCheck en la sección Agentes IA.',
  },
  {
    route: 'coverage_ai',
    pattern: /cubr|cobertura|incluye|ampara|protege|indemniz|reclam/,
    types: ['coverage', 'limit', 'deductible', 'copay', 'waiting_period', 'exclusion'],
  },
];

function routeQuestion(question) {
  const plain = stripAccents(question.toLowerCase());
  return ROUTES.find((r) => r.pattern.test(plain)) ?? { route: 'general', types: undefined };
}

const summary = (row) => ({
  id: row.id,
  policyId: row.policyId,
  versionId: row.policyVersionId,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

async function findOwn(ctx, id) {
  const row = await ChatConversation.findOne({ where: { id, ...ownerScope(ctx) } });
  if (!row) throw notFound();
  return row;
}

async function list(ctx) {
  const rows = await ChatConversation.findAll({
    where: ownerScope(ctx),
    order: [['updatedAt', 'DESC']],
    limit: MAX_CONVERSATIONS,
  });
  return rows.map(summary);
}

async function create(ctx, { policyId, versionId }) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  if ((await ChatConversation.count({ where: ownerScope(ctx) })) >= MAX_CONVERSATIONS)
    throw new AppError(409, 'CONVERSATION_LIMIT', 'Elimine conversaciones anteriores para crear una nueva');
  return summary(await ChatConversation.create({ ...ownerScope(ctx), policyId, policyVersionId: versionId }));
}

async function history(conversationId) {
  const rows = await ChatMessage.findAll({ where: { conversationId }, order: [['createdAt', 'ASC']] });
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    createdAt: row.createdAt,
    ...decryptJson(row.contentEncrypted),
  }));
}

async function get(ctx, id) {
  const row = await findOwn(ctx, id);
  return { ...summary(row), messages: await history(id) };
}

async function exportOwn(ctx) {
  const conversations = await ChatConversation.findAll({ where: ownerScope(ctx), order: [['createdAt', 'ASC']] });
  return Promise.all(conversations.map(async (row) => ({ ...summary(row), messages: await history(row.id) })));
}

async function remove(ctx, id) {
  const row = await findOwn(ctx, id);
  await sequelize.transaction(async (transaction) => {
    const messages = await ChatMessage.findAll({ where: { conversationId: id }, transaction });
    const ids = messages.map((message) => message.aiInteractionId).filter(Boolean);
    // La fila técnica se conserva (cuota y trazabilidad); su contenido y citas se eliminan.
    await AiCitation.destroy({ where: { aiInteractionId: ids }, transaction });
    await AiInteraction.update({ resultEncrypted: null }, { where: { id: ids, ...ownerScope(ctx) }, transaction });
    await ChatMessage.destroy({ where: { conversationId: id }, transaction });
    await row.destroy({ transaction });
  });
}

async function saveExchange(conversation, message, assistant, aiInteractionId) {
  const now = Date.now();
  await sequelize.transaction(async (transaction) => {
    const add = (fields, offset) =>
      ChatMessage.create(
        { conversationId: conversation.id, createdAt: new Date(now + offset), ...fields },
        { transaction },
      );
    await add({ role: 'user', contentEncrypted: encryptJson({ text: message }) }, 0);
    await add({ role: 'assistant', contentEncrypted: encryptJson(assistant), aiInteractionId }, 1);
    conversation.changed('updatedAt', true);
    await conversation.save({ transaction });
  });
}

// Un envío a la vez por conversación: evita dos llamadas al proveedor por el mismo mensaje.
const sending = new Set();

async function send(ctx, id, message) {
  await interactions.assertCanRun(ctx);
  const conversation = await findOwn(ctx, id);
  if (sending.has(id))
    throw new AppError(409, 'PROCESSING_IN_PROGRESS', 'La consulta anterior todavía se está procesando');
  sending.add(id);
  try {
    return await exchange(ctx, conversation, message);
  } finally {
    sending.delete(id);
  }
}

async function exchange(ctx, conversation, message) {
  const { id } = conversation;
  const version = await policies.getOwnVersion(ctx, conversation.policyId, conversation.policyVersionId);
  const previous = await history(id);
  if (previous.length >= MAX_MESSAGES)
    throw new AppError(409, 'CONVERSATION_FULL', 'La conversación alcanzó su límite; cree una nueva');
  const { route, types } = routeQuestion(message);
  let { hint } = routeQuestion(message);
  let reply;
  if (route === 'claim_assistant') {
    const claimId = await claims.findLatestForPolicy(ctx, conversation.policyId);
    if (claimId)
      reply = await answers.askClaimAssistant(ctx, {
        claimId,
        versionId: conversation.policyVersionId,
        question: message,
      });
    else hint = 'Registre un seguimiento en Mis reembolsos para recibir orientación sobre requisitos.';
  }
  if (!reply)
    reply = await answerQuestion(ctx, {
      agent: 'seguro_chat',
      version,
      question: message,
      types,
      withKnowledge: true,
      history: previous
        .filter((m) => m.role === 'user')
        .slice(-3)
        .map((m) => redact(m.text, version))
        .join('\n'),
    });
  if (hint) reply.result.notFound = [...reply.result.notFound, hint];
  const { status, mode, result, disclaimer } = reply;
  const assistant = { status, mode, route, result, disclaimer };
  await saveExchange(conversation, message, assistant, reply.interactionId);
  return { ...assistant, policyVersion: reply.policyVersion };
}

module.exports = { create, exportOwn, get, list, remove, routeQuestion, send };

/** RF-17: borra conversaciones y mensajes (cascada). */
async function eraseOwn(userId, transaction) {
  for (const sql of ['DELETE FROM chat_conversations WHERE user_id = :userId']) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
