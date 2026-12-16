// RF-25 / HU-25: registro y consulta de la auditoría técnica. Solo admite el catálogo de acciones
// y una lista cerrada de campos: no hay forma de adjuntar contraseñas, tokens ni contenido.
// No depende de otros módulos para que cualquiera pueda usarlo sin ciclos.
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const { AuditLog } = require('../../database/models');
const requestContext = require('../../shared/context/request-context');

const ACTIONS = Object.freeze([
  'auth.login',
  'auth.logout',
  'auth.refresh_reuse',
  'auth.password_reset.completed',
  'auth.registered',
  'auth.email_verified',
  'access.user_updated',
  'admin.user_lookup',
  'organization.created',
  'organization.status_changed',
  'privacy.consent_changed',
  'privacy.request_created',
  'privacy.request_cancelled',
  'privacy.request_transitioned',
  'privacy.exported',
  'privacy.rectified',
  'account.deletion.requested',
  'account.deletion.reauth_denied',
  'account.deletion.failed',
  'account.deletion.completed',
  'account.deletion.notice',
  'catalog.item_created',
  'catalog.item_updated',
  'document.consolidated',
  'policy.insurer_linked',
  'policy.insurer_unlinked',
]);
const OUTCOMES = Object.freeze(['success', 'denied', 'failure']);

/**
 * Registra un evento. Con `transaction`, forma parte de la operación (si falla, se deshace);
 * sin ella, un fallo se anota sin interrumpir la petición.
 */
async function record(event, { transaction } = {}) {
  const context = requestContext.current();
  const auth = context?.req?.auth;
  if (!ACTIONS.includes(event.action)) throw new Error('Acción de auditoría desconocida');
  const row = {
    action: event.action,
    outcome: event.outcome ?? 'success',
    actorUserId: event.actorUserId === undefined ? (auth?.userId ?? null) : event.actorUserId,
    actorRole: event.actorRole === undefined ? (auth?.role ?? null) : event.actorRole,
    resourceType: event.resourceType ?? null,
    resourceId: event.resourceId ?? null,
    organizationId: event.organizationId ?? null,
    detailCode: event.detailCode ?? null,
    correlationId: context?.correlationId ?? randomUUID(),
  };
  if (transaction) return AuditLog.create(row, { transaction });
  try {
    return await AuditLog.create(row);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`Auditoría no registrada (${event.action}): ${error.name}`);
    return null;
  }
}

async function list({ action, outcome, actorId, from, to, page, pageSize }) {
  const where = {
    ...(action && { action }),
    ...(outcome && { outcome }),
    ...(actorId && { actorUserId: actorId }),
    ...((from || to) && {
      occurredAt: { ...(from && { [Op.gte]: new Date(from) }), ...(to && { [Op.lte]: new Date(to) }) },
    }),
  };
  const { rows, count } = await AuditLog.findAndCountAll({
    // Lista explícita: una columna nueva no se publica sin decidirlo.
    attributes: [
      'id',
      'occurredAt',
      'actorUserId',
      'actorRole',
      'action',
      'outcome',
      'resourceType',
      'resourceId',
      'organizationId',
      'correlationId',
      'detailCode',
    ],
    where,
    order: [
      ['occurredAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { items: rows.map((row) => row.get({ plain: true })), page, pageSize, total: count };
}

module.exports = { ACTIONS, OUTCOMES, list, record };
