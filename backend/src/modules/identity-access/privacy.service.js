// Centro de Privacidad inicial (tarea 1.7, M13). Todas las operaciones reciben el AccessContext:
// el titular SIEMPRE sale del contexto (nunca de la petición) y lo ajeno responde 404.
// Alcance preliminar, sujeto a validación jurídica (Ley 8968): consulta, rectificación del
// nombre, exportación, consentimiento específico (otorgar/revocar) y registro de solicitudes.
// Ninguna solicitud ejecuta eliminaciones: solo se registran y se atienden manualmente.
const audit = require('../platform-administration/audit.service');
const { UniqueConstraintError } = require('sequelize');
const {
  sequelize,
  LegalDocument,
  LegalDocumentVersion,
  PrivacyRequest,
  User,
  UserConsent,
} = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { evaluateRegistrationVersions, findRegistrationVersions } = require('./legal-document.service');
const policies = require('../insurance-policies/policy.service');
const clauses = require('../insurance-policies/clause.service');
const profile = require('./profile.service');
const documents = require('../document-management/document.service');
const claims = require('../claims-tracking/claims.service');
const finance = require('../insurance-finance/finance.service');
const interactions = require('../insurance-intelligence/interaction.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');
const conversations = require('../insurance-intelligence/chat.service');
const notifications = require('../notifications/transactional.service');

const OPEN_STATUSES = ['received', 'in_review'];
// Transiciones que puede registrar la administración. Ninguna borra datos.
const ADMIN_TRANSITIONS = Object.freeze({
  received: ['in_review', 'rejected'],
  in_review: ['completed', 'rejected'],
});
const REVOCABLE_PURPOSE = 'specific_consent';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

// Respuestas mínimas: listas de campos explícitas (nunca el modelo completo).
const serializeAccount = (user) => ({
  id: user.id,
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  status: user.status,
  emailVerifiedAt: user.emailVerifiedAt,
  createdAt: user.createdAt,
});
const serializeRequest = (row) => ({
  id: row.id,
  requestType: row.requestType,
  status: row.status,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  resolvedAt: row.resolvedAt,
});
const serializeConsent = (row) => ({
  id: row.id,
  purpose: row.purpose,
  decision: row.decision,
  recordedAt: row.grantedAt,
  documentType: row.legalDocumentVersion?.document?.documentType ?? null,
  documentVersion: row.legalDocumentVersion?.version ?? null,
});

async function findOwnAccount(ctx, transaction) {
  const user = await User.findOne({
    where: { id: ownerScope(ctx, 'userId').userId },
    attributes: ['id', 'fullName', 'email', 'role', 'status', 'emailVerifiedAt', 'createdAt'],
    transaction,
  });
  if (!user) throw notFound();
  return user;
}

async function findOwnConsents(ctx, transaction) {
  return UserConsent.findAll({
    where: ownerScope(ctx),
    include: [
      {
        model: LegalDocumentVersion,
        as: 'legalDocumentVersion',
        attributes: ['id', 'version'],
        include: [{ model: LegalDocument, as: 'document', attributes: ['documentType'] }],
      },
    ],
    order: [
      ['grantedAt', 'ASC'],
      ['createdAt', 'ASC'],
    ],
    transaction,
  });
}

/** Estado vigente por finalidad = último evento registrado (historial append-only). */
function currentConsents(rows) {
  const current = new Map();
  for (const row of rows) current.set(row.purpose, row);
  return [...current.values()].map(serializeConsent);
}

async function listConsents(ctx) {
  const rows = await findOwnConsents(ctx);
  return { current: currentConsents(rows), history: rows.map(serializeConsent) };
}

async function listRequests(ctx) {
  const rows = await PrivacyRequest.findAll({ where: ownerScope(ctx), order: [['createdAt', 'DESC']] });
  return rows.map(serializeRequest);
}

/** Derecho de acceso: datos personales que la plataforma conserva hoy del titular. */
async function getMyData(ctx) {
  const [account, consents, requests] = await Promise.all([findOwnAccount(ctx), listConsents(ctx), listRequests(ctx)]);
  return { account: serializeAccount(account), consents, privacyRequests: requests };
}

/** Exportación portable (JSON). Mismo contenido que la consulta, con fecha de generación. */
async function exportMyData(ctx, now = new Date()) {
  ownerScope(ctx);
  const [
    core,
    ownPolicies,
    ownDocuments,
    ownClaims,
    ownExpenses,
    ownInteractions,
    ownConversations,
    ownNotices,
    ownAgentMemory,
    ownConsolidations,
  ] = await Promise.all([
    getMyData(ctx),
    policies.exportOwn(ctx),
    documents.exportOwn(ctx),
    claims.exportOwn(ctx),
    finance.exportOwn(ctx),
    interactions.exportOwn(ctx),
    conversations.exportOwn(ctx),
    notifications.exportOwn(ctx),
    agentMemory.exportOwn(ctx),
    documents.exportOwnConsolidations(ctx),
  ]);
  const policiesWithClauses = await Promise.all(
    ownPolicies.map(async (policy) => ({
      ...policy,
      versions: await Promise.all(
        policy.versions.map(async (version) => ({
          ...version,
          // Incluye el histórico (cláusulas sustituidas por reanálisis) con su estado.
          clauses: await clauses.listForVersion(ctx, policy.id, version.id, { scope: 'all' }),
        })),
      ),
    })),
  );
  await audit.record({ action: 'privacy.exported' });
  return {
    format: 'seguria.personal-data.v2',
    generatedAt: now.toISOString(),
    ...core,
    policies: policiesWithClauses,
    documents: ownDocuments,
    documentConsolidations: ownConsolidations,
    claimTrackings: ownClaims,
    financialMovements: ownExpenses,
    aiInteractions: ownInteractions,
    conversations: ownConversations,
    notifications: ownNotices,
    agentMemory: ownAgentMemory,
    exclusions: [
      'Credenciales, hashes de contraseñas, tokens y datos de terceros no forman parte de esta exportación.',
    ],
  };
}

/** Rectificación: solo el nombre. El correo exige verificación y queda fuera de esta tarea. */
async function rectifyMyData(ctx, { fullName }) {
  const account = await findOwnAccount(ctx);
  await profile.updateFullName(account.id, fullName);
  return serializeAccount({ ...account.get(), fullName });
}

/**
 * Otorga o revoca el consentimiento específico. Append-only: nunca modifica la evidencia
 * anterior; registra un evento nuevo. Idempotente si el estado ya coincide.
 */
async function setSpecificConsent(ctx, decision, now = new Date()) {
  return sequelize.transaction(async (transaction) => {
    // Bloqueo de la fila del titular: serializa cambios concurrentes de su consentimiento.
    await User.findOne({
      where: ownerScope(ctx, 'id'),
      attributes: ['id'],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const rows = (await findOwnConsents(ctx, transaction)).filter((row) => row.purpose === REVOCABLE_PURPOSE);
    const latest = rows.at(-1);
    const latestDecision = latest?.decision === 'granted' ? 'granted' : 'revoked';
    if (latest && latestDecision === decision) return serializeConsent(latest);
    if (!latest && decision === 'revoked') {
      throw new AppError(409, 'CONSENT_NOT_GRANTED', 'No hay un consentimiento vigente que revocar');
    }

    let versionId = latest?.legalDocumentVersionId;
    if (decision === 'granted') {
      // Otorgar exige la versión vigente publicada; el cliente nunca elige la versión.
      let applicable;
      try {
        applicable = evaluateRegistrationVersions(await findRegistrationVersions({ transaction }), now);
      } catch {
        applicable = [];
      }
      const version = applicable.find((item) => item.document.documentType === REVOCABLE_PURPOSE);
      if (!version) throw new AppError(409, 'CONSENT_UNAVAILABLE', 'El consentimiento específico no está disponible');
      versionId = version.id;
    }
    const created = await UserConsent.create(
      { userId: ctx.userId, legalDocumentVersionId: versionId, purpose: REVOCABLE_PURPOSE, decision, grantedAt: now },
      { transaction },
    );
    await audit.record({ action: 'privacy.consent_changed', detailCode: decision }, { transaction });
    const withVersion = await UserConsent.findByPk(created.id, {
      include: [
        {
          model: LegalDocumentVersion,
          as: 'legalDocumentVersion',
          attributes: ['id', 'version'],
          include: [{ model: LegalDocument, as: 'document', attributes: ['documentType'] }],
        },
      ],
      transaction,
    });
    return serializeConsent(withVersion);
  });
}

async function createRequest(ctx, requestType) {
  try {
    const row = await PrivacyRequest.create({ ...ownerScope(ctx), requestType, status: 'received' });
    await audit.record({
      action: 'privacy.request_created',
      resourceType: 'privacy_request',
      resourceId: row.id,
      detailCode: requestType,
    });
    return serializeRequest(row);
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AppError(409, 'PRIVACY_REQUEST_ALREADY_OPEN', 'Ya tiene una solicitud abierta de este tipo');
    }
    throw error;
  }
}

/** El titular puede cancelar su solicitud mientras no haya entrado en revisión. */
async function cancelRequest(ctx, requestId, now = new Date()) {
  const [count, rows] = await PrivacyRequest.update(
    { status: 'cancelled', resolvedAt: now },
    { where: { id: requestId, ...ownerScope(ctx), status: 'received' }, returning: true },
  );
  if (count === 1) {
    await audit.record({ action: 'privacy.request_cancelled', resourceType: 'privacy_request', resourceId: requestId });
    return serializeRequest(rows[0]);
  }
  const exists = await PrivacyRequest.findOne({ where: { id: requestId, ...ownerScope(ctx) }, attributes: ['id'] });
  if (!exists) throw notFound();
  throw new AppError(409, 'PRIVACY_REQUEST_NOT_CANCELLABLE', 'La solicitud ya no puede cancelarse');
}

/**
 * Bandeja administrativa: solo metadatos (tipo, estado, fechas e identificador seudónimo del
 * titular). Nunca nombre, correo ni contenido privado.
 */
async function listRequestsForAdmin(ctx, { status } = {}) {
  if (ctx?.role !== 'platform_admin') throw notFound();
  const rows = await PrivacyRequest.findAll({
    where: status ? { status } : {},
    order: [['createdAt', 'ASC']],
    limit: 200,
  });
  return rows.map((row) => ({ ...serializeRequest(row), userId: row.userId }));
}

async function getAdminRequestStatusCounts(ctx) {
  if (ctx?.role !== 'platform_admin') throw notFound();
  const rows = await PrivacyRequest.findAll({
    attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
    group: ['status'],
    raw: true,
  });
  return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
}

async function transitionRequest(ctx, requestId, status, now = new Date()) {
  if (ctx?.role !== 'platform_admin') throw notFound();
  return sequelize.transaction(async (transaction) => {
    // Orden de bloqueos users → privacy_requests, igual que la baja propia (RF-17).
    const target = await PrivacyRequest.findByPk(requestId, { attributes: ['userId'], transaction });
    if (!target) throw notFound();
    const owner = await User.findByPk(target.userId, {
      attributes: ['status'],
      lock: transaction.LOCK.SHARE,
      transaction,
    });
    const row = await PrivacyRequest.findByPk(requestId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!row) throw notFound();
    if (!(ADMIN_TRANSITIONS[row.status] ?? []).includes(status)) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'La transición de estado no es válida');
    }
    // RF-17: la baja la ejecuta el titular; no puede declararse atendida sin haberse ejecutado.
    if (row.requestType === 'deletion') {
      if (status === 'completed' || owner?.status === 'pending_deletion') {
        throw new AppError(409, 'DELETION_IS_SELF_SERVICE', 'La baja se ejecuta desde la cuenta del titular');
      }
    }
    await row.update(
      { status, handledByUserId: ctx.userId, resolvedAt: OPEN_STATUSES.includes(status) ? null : now },
      { transaction },
    );
    await audit.record(
      {
        action: 'privacy.request_transitioned',
        resourceType: 'privacy_request',
        resourceId: row.id,
        detailCode: status,
      },
      { transaction },
    );
    return { ...serializeRequest(row), userId: row.userId };
  });
}

module.exports = {
  ADMIN_TRANSITIONS,
  cancelRequest,
  createRequest,
  exportMyData,
  getMyData,
  getAdminRequestStatusCounts,
  listConsents,
  listRequests,
  listRequestsForAdmin,
  rectifyMyData,
  setSpecificConsent,
  transitionRequest,
};
