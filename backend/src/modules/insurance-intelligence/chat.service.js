// SeguroChat: agente conversacional y orquestador (ADR 0032). El MODELO decide qué consultar o
// a quién delegar; aquí quedan la autorización, la memoria de corto plazo y el historial cifrado.
const { sequelize, AiCitation, AiInteraction, ChatConversation, ChatMessage } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { decryptJson, encryptJson } = require('../../shared/crypto/field-crypto');
const policies = require('../insurance-policies/policy.service');
const claims = require('../claims-tracking/claims.service');
const interactions = require('./interaction.service');
const memory = require('./agent-memory.service');
const { DISCLAIMER } = require('./answer.service');
const { execute } = require('./agents/execute');
const { answerFromData } = require('./chat-answers');
const { hintFor, routeQuestion } = require('./agents/routing');
const { redact } = require('./text-safety');
const { requestsPrivateDisclosure } = require('./safety-intents');
const assistance = require('../assistance/assistance.service');
const { PRIVATE_REFUSAL, classifyLocalMessage, withInsurerContact } = require('./social-intents');

const MAX_MESSAGES = 60;
const MAX_CONVERSATIONS = 30;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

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
    // Orden fijo de bloqueos (titular → conversación) para no interbloquear con las escrituras.
    await memory.forgetConversation(ctx, id, transaction);
    await ChatConversation.findOne({ where: { id }, lock: transaction.LOCK.UPDATE, transaction });
    const messages = await ChatMessage.findAll({ where: { conversationId: id }, transaction });
    const ids = messages.map((message) => message.aiInteractionId).filter(Boolean);
    // La fila técnica se conserva (cuota y trazabilidad); su contenido y citas se eliminan.
    await discardResults(ctx, ids, transaction);
    await ChatMessage.destroy({ where: { conversationId: id }, transaction });
    await row.destroy({ transaction });
  });
}

/** El contenido y las citas de una respuesta que ya no tendrá mensaje no se conservan. */
async function discardResults(ctx, rawIds, transaction) {
  // Las respuestas locales (saludos, rechazos) no tienen interacción técnica asociada.
  const ids = rawIds.filter(Boolean);
  if (ids.length === 0) return;
  await AiCitation.destroy({ where: { aiInteractionId: ids }, transaction });
  await AiInteraction.update({ resultEncrypted: null }, { where: { id: ids, ...ownerScope(ctx) }, transaction });
}

async function saveExchange(ctx, conversation, message, assistant, aiInteractionId) {
  const now = Date.now();
  const saved = await sequelize.transaction(async (transaction) => {
    // La conversación pudo borrarse mientras el modelo respondía.
    const alive = await ChatConversation.findOne({
      where: { id: conversation.id, ...ownerScope(ctx) },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!alive) {
      await discardResults(ctx, [aiInteractionId], transaction);
      return false;
    }
    const add = (fields, offset) =>
      ChatMessage.create(
        { conversationId: conversation.id, createdAt: new Date(now + offset), ...fields },
        { transaction },
      );
    await add({ role: 'user', contentEncrypted: encryptJson({ text: message }) }, 0);
    await add({ role: 'assistant', contentEncrypted: encryptJson(assistant), aiInteractionId }, 1);
    alive.changed('updatedAt', true);
    await alive.save({ transaction });
    return true;
  });
  if (!saved) throw notFound();
}

// Un envío a la vez por conversación: evita dos llamadas al proveedor por el mismo mensaje.
const sending = new Set();

async function send(ctx, id, message) {
  // Primero la propiedad: un tercero recibe 404 antes que cualquier 403 o 503 de IA.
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

const SHORT_TERM_MESSAGES = 8;
const SHORT_TERM_CHARS = 2_500;

/** Memoria de corto plazo: turnos recientes de AMBAS partes, minimizados y acotados. */
function shortTerm(messages, version) {
  const lines = [];
  let size = 0;
  for (const message of messages.slice(-SHORT_TERM_MESSAGES).reverse()) {
    // Respuestas locales con montos o expediente: nunca viajan a un proveedor.
    if (message.private) continue;
    const text =
      message.role === 'user'
        ? `Titular: ${message.text}`
        : `Asistente: ${[message.text ?? '', ...(message.result?.points ?? []).map((p) => p.statement), message.clarification ?? ''].join(' ')}`;
    const line = redact(text, version).slice(0, 600);
    size += line.length;
    if (size > SHORT_TERM_CHARS) break;
    lines.unshift(line);
  }
  return lines.join('\n');
}

/** Tema respondido: lo declara el modelo; si no, la delegación realizada. */
function routeOf(outcome, question) {
  if (!outcome) return routeQuestion(question).route;
  const topic = outcome.kind === 'final' ? outcome.output.topic : 'general';
  if (topic !== 'general') return topic;
  return outcome.run.state.actions.find((a) => a.agent !== 'seguro_chat')?.agent ?? 'general';
}

const ANSWERED_LOCALLY = new Set(['social', 'emergency', 'accident_howto', 'urgent_care']);
// Contacto de la aseguradora solo si el directorio publicado (verificado y vigente) tiene uno de siniestros o asistencia.
const INSURER_ROLE = /siniestro|reclam|asistencia|aseguradora|emergencia|cabina/i;
async function verifiedInsurerContact(ctx, policyId) {
  try {
    const contacts = await assistance.contactsForPolicy(ctx, policyId);
    return contacts.find((c) => (c.phone || c.email) && INSURER_ROLE.test(c.role ?? '')) ?? null;
  } catch {
    return null;
  }
}

/** Respuesta local: sin modelo, sin cuota y sin citas. `kind` la identifica ante la interfaz. */
const localReply = (kind, text) => ({
  // Lo social y el aviso del 911 cuentan como respondidos; rechazos y temas ajenos no tienen respaldo en la póliza.
  status: ANSWERED_LOCALLY.has(kind) ? 'answered' : 'insufficient_info',
  mode: 'none',
  route: 'general',
  kind,
  text,
  result: { points: [], notFound: [], needsConfirmation: [] },
  activity: [],
  disclaimer: DISCLAIMER,
});

async function exchange(ctx, conversation, message) {
  const { id } = conversation;
  const version = await policies.getOwnVersion(ctx, conversation.policyId, conversation.policyVersionId);
  let previous = await history(id);
  if (previous.length >= MAX_MESSAGES)
    throw new AppError(409, 'CONVERSATION_FULL', 'La conversación alcanzó su límite; cree una nueva');
  const local = classifyLocalMessage(message);
  if (local) {
    const text =
      local.kind === 'accident_howto'
        ? withInsurerContact(local.text, await verifiedInsurerContact(ctx, conversation.policyId))
        : local.text;
    const assistant = { ...localReply(local.kind, text), ...(local.links && { links: local.links }) };
    await saveExchange(ctx, conversation, message, assistant, null);
    return { ...assistant, policyVersion: { id: version.versionId, versionNumber: version.versionNumber } };
  }
  // Datos exactos (PDF y registros propios): sin modelo, sin consentimiento, sin cuota y sin memoria.
  const exact = await answerFromData(ctx, {
    version,
    message,
    previousUserMessages: previous.filter((m) => m.role === 'user').map((m) => m.text),
  });
  if (exact) {
    // HU-29 a HU-36: toda ejecución queda registrada, también la determinista (modo «none»).
    const interaction = await interactions.record(ctx, {
      agent: 'seguro_chat',
      policyId: conversation.policyId,
      policyVersionId: conversation.policyVersionId,
      promptVersion: 'sin-llamada',
      isSimulated: false,
      status: exact.status,
      result: { engine: 'chat-answers.v1', ...exact },
    });
    await saveExchange(ctx, conversation, message, exact, interaction.id);
    return { ...exact, policyVersion: { id: version.versionId, versionNumber: version.versionNumber } };
  }
  // Camino con modelo: la generación de memoria se captura antes de leer lo que viajará al proveedor.
  const memoryGeneration = await interactions.assertCanRun(ctx);
  previous = await history(id);
  const claimId = await claims.findLatestForPolicy(ctx, conversation.policyId);
  const reply = await execute(ctx, 'seguro_chat', {
    scope: { version, conversationId: id, claimId, memoryGeneration },
    question: message,
    // Turnos anteriores del TITULAR: sirven para comprobar datos que él mismo aportó.
    userHistory: previous
      .filter((m) => m.role === 'user')
      .slice(-4)
      .map((m) => redact(m.text, version)),
    sections: { 'historial de esta conversación (contexto, no es evidencia)': shortTerm(previous, version) },
  });
  const { status, mode, result, activity, clarification, calculation, scenario, stopReason } = reply;
  // Petición de datos de otras personas o de instrucciones internas: rechazo firme y sin contenido.
  if (reply.stopReason === 'abstention' && requestsPrivateDisclosure(message)) {
    const assistant = { ...localReply('private_refusal', PRIVATE_REFUSAL), stopReason: 'abstention' };
    await saveExchange(ctx, conversation, message, assistant, reply.interactionId);
    return { ...assistant, policyVersion: { id: version.versionId, versionNumber: version.versionNumber } };
  }
  const route = routeOf(reply.outcome, message);
  const hint =
    route === 'claim_assistant' && !claimId
      ? 'Registre un seguimiento en Mis reembolsos para recibir orientación sobre requisitos.'
      : !calculation && hintFor(route);
  if (hint) result.notFound = [...result.notFound, hint];
  const assistant = {
    status,
    mode,
    route,
    result,
    activity,
    ...(stopReason && { stopReason }),
    ...(clarification && { clarification }),
    ...(calculation && { calculation, scenario }),
    disclaimer: DISCLAIMER,
  };
  await saveExchange(ctx, conversation, message, assistant, reply.interactionId);
  return { ...assistant, policyVersion: { id: version.versionId, versionNumber: version.versionNumber } };
}

module.exports = { create, exportOwn, get, list, remove, routeQuestion, send };

/** RF-17: borra conversaciones y mensajes (cascada). */
async function eraseOwn(userId, transaction) {
  for (const sql of ['DELETE FROM chat_conversations WHERE user_id = :userId']) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
