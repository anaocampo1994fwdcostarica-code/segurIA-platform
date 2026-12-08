// Asignación de roles por un administrador de plataforma (tarea 1.6).
// Reglas:
// - Roles asignables por API: insured e insurer_manager (el esquema lo impone). platform_admin
//   NUNCA se concede ni se retira por API, y un administrador no puede cambiar su propio acceso.
// - Un insurer_manager pertenece a una sola organización activa; un insured no tiene membresía.
// - Todo cambio efectivo revoca las sesiones vigentes del usuario (motivo 'admin').
// Orden de bloqueos: users (FOR UPDATE) → organization_memberships → organizations (FOR SHARE) →
// auth_sessions; compatible con el orden de auth.service (users → auth_sessions).
const audit = require('../platform-administration/audit.service');
const { Op } = require('sequelize');
const { sequelize, AuthSession, User, UserRole } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { guardDatabase } = require('../../shared/database/guard-database');
const organizations = require('../organizations/organization.service');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

/** Revoca todas las sesiones vigentes de los usuarios indicados (dentro de la transacción dada). */
async function revokeUserSessions(userIds, now, transaction) {
  if (userIds.length === 0) return 0;
  const [count] = await AuthSession.update(
    { revokedAt: now, revokedReason: 'admin' },
    { where: { userId: { [Op.in]: userIds }, revokedAt: null }, transaction },
  );
  return count;
}

const toAccount = (user, organizationId) => ({
  id: user.id,
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  status: user.status,
  organizationId,
});

/** Metadatos de cuenta (nunca contenido privado) para que el administrador localice a un usuario. */
async function findAccountByEmail(email) {
  return guardDatabase(async () => {
    const user = await User.findOne({ where: { email }, attributes: ['id', 'fullName', 'email', 'role', 'status'] });
    if (!user) throw notFound();
    await audit.record({ action: 'admin.user_lookup', resourceType: 'user', resourceId: user.id });
    return toAccount(user, await organizations.getMembershipOrganizationId(user.id));
  });
}

async function getPlatformAccountCounts() {
  const [roles, statuses] = await Promise.all([
    User.findAll({
      attributes: ['role', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['role'],
      raw: true,
    }),
    User.findAll({
      attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['status'],
      raw: true,
    }),
  ]);
  return {
    byRole: Object.fromEntries(roles.map((row) => [row.role, Number(row.count)])),
    byStatus: Object.fromEntries(statuses.map((row) => [row.status, Number(row.count)])),
  };
}

async function assignAccess(actorUserId, targetUserId, access, now = new Date()) {
  if (actorUserId === targetUserId) {
    throw new AppError(403, 'SELF_ACCESS_CHANGE', 'No puede modificar su propio acceso');
  }
  return guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      const user = await User.findByPk(targetUserId, {
        attributes: ['id', 'fullName', 'email', 'role', 'status'],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!user || ['pending_deletion', 'deleted'].includes(user.status)) throw notFound();
      if (user.role === 'platform_admin') {
        throw new AppError(403, 'FORBIDDEN', 'No tiene permisos para realizar esta acción');
      }
      const currentOrganizationId = await organizations.getMembershipOrganizationId(user.id, transaction);
      const targetOrganizationId = access.role === 'insurer_manager' ? access.organizationId : null;
      if (targetOrganizationId) await organizations.assertAssignableOrganization(targetOrganizationId, transaction);

      const changed = user.role !== access.role || currentOrganizationId !== targetOrganizationId;
      if (changed) {
        await organizations.setMembership(user.id, targetOrganizationId, transaction);
        if (user.role !== access.role) {
          // C03: la asignación es la fuente de verdad; la base actualiza la copia en users.
          const [assigned] = await UserRole.update(
            { roleCode: access.role },
            { where: { userId: user.id }, transaction },
          );
          if (assigned !== 1) throw new Error('Asignación de rol incoherente');
          user.set('role', access.role);
        }
        await revokeUserSessions([user.id], now, transaction);
        await audit.record(
          {
            action: 'access.user_updated',
            actorUserId,
            resourceType: 'user',
            resourceId: user.id,
            organizationId: targetOrganizationId,
            detailCode: access.role,
          },
          { transaction },
        );
      }
      return { ...toAccount(user, targetOrganizationId), sessionsRevoked: changed };
    }),
  );
}

/** Desactiva/activa una organización revocando, en la misma transacción, las sesiones de sus gestores. */
function setOrganizationStatus(organizationId, isActive, now = new Date()) {
  return organizations.setOrganizationStatus(organizationId, isActive, {
    onDeactivate: (userIds, transaction) => revokeUserSessions(userIds, now, transaction),
  });
}

module.exports = {
  assignAccess,
  findAccountByEmail,
  getPlatformAccountCounts,
  revokeUserSessions,
  setOrganizationStatus,
};
