// Organizaciones aseguradoras y membresías de gestores (tarea 1.6).
// Este módulo solo usa sus propios modelos. Lo que afecta a usuarios o sesiones (rol, revocación)
// vive en identity-access y se coordina mediante servicios públicos y una transacción compartida.
// Solo se exponen metadatos institucionales; nunca datos privados de asegurados.
const audit = require('../platform-administration/audit.service');
const { UniqueConstraintError } = require('sequelize');
const { sequelize, Organization, OrganizationMembership } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { guardDatabase } = require('../../shared/database/guard-database');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

const toOrganization = (row) => ({
  id: row.id,
  name: row.name,
  legalId: row.legalId,
  isActive: row.isActive,
  createdAt: row.createdAt,
});

async function getOrganization(organizationId) {
  const row = await guardDatabase(() => Organization.findByPk(organizationId));
  if (!row) throw notFound();
  return toOrganization(row);
}

async function getActiveOrganization(organizationId, { transaction } = {}) {
  const row = await guardDatabase(() =>
    Organization.findOne({
      where: { id: organizationId, isActive: true },
      attributes: ['id', 'name', 'isActive'],
      transaction,
    }),
  );
  return row ? { id: row.id, name: row.name, isActive: row.isActive } : null;
}

async function listOrganizations() {
  const rows = await guardDatabase(() => Organization.findAll({ order: [['name', 'ASC']] }));
  return rows.map(toOrganization);
}

async function getOrganizationStatusCounts() {
  const rows = await guardDatabase(() =>
    Organization.findAll({
      attributes: ['isActive', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['isActive'],
      raw: true,
    }),
  );
  return Object.fromEntries(rows.map((row) => [String(row.isActive), Number(row.count)]));
}

async function createOrganization({ name, legalId }) {
  try {
    const organization = toOrganization(await guardDatabase(() => Organization.create({ name, legalId })));
    await audit.record({
      action: 'organization.created',
      resourceType: 'organization',
      resourceId: organization.id,
      organizationId: organization.id,
    });
    return organization;
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AppError(409, 'ORGANIZATION_EXISTS', 'Ya existe una organización con ese identificador legal');
    }
    throw error;
  }
}

/**
 * Activa o desactiva una organización. Al desactivarla se invoca onDeactivate(memberUserIds,
 * transaction) dentro de la MISMA transacción (identity-access revoca las sesiones).
 */
async function setOrganizationStatus(organizationId, isActive, { onDeactivate } = {}) {
  return guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      const row = await Organization.findByPk(organizationId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!row) throw notFound();
      if (row.isActive !== isActive) {
        await row.update({ isActive }, { transaction });
        await audit.record(
          {
            action: 'organization.status_changed',
            resourceType: 'organization',
            resourceId: row.id,
            organizationId: row.id,
            detailCode: isActive ? 'activated' : 'deactivated',
          },
          { transaction },
        );
        if (!isActive && onDeactivate) {
          const members = await OrganizationMembership.findAll({
            where: { organizationId },
            attributes: ['userId'],
            transaction,
          });
          await onDeactivate(
            members.map((member) => member.userId),
            transaction,
          );
        }
      }
      return toOrganization(row);
    }),
  );
}

/** Organización ACTIVA de un usuario (id) o null. Sin guardDatabase: lo aplica el llamador. */
async function getActiveOrganizationId(userId, transaction) {
  const membership = await OrganizationMembership.findOne({
    where: { userId },
    attributes: ['organizationId'],
    include: [{ model: Organization, as: 'organization', attributes: ['id', 'isActive'], required: true }],
    transaction,
  });
  return membership?.organization?.isActive ? membership.organization.id : null;
}

/** Id de la organización de la membresía (activa o no) o null. */
async function getMembershipOrganizationId(userId, transaction) {
  const membership = await OrganizationMembership.findOne({
    where: { userId },
    attributes: ['organizationId'],
    transaction,
    ...(transaction && { lock: transaction.LOCK.UPDATE }),
  });
  return membership?.organizationId ?? null;
}

/** Metadatos de la organización del gestor (para /me) o null. */
async function getMembershipOrganization(userId) {
  const membership = await guardDatabase(() =>
    OrganizationMembership.findOne({
      where: { userId },
      include: [{ model: Organization, as: 'organization', attributes: ['id', 'name', 'isActive'] }],
    }),
  );
  const organization = membership?.organization;
  return organization ? { id: organization.id, name: organization.name, isActive: organization.isActive } : null;
}

/** Exige una organización existente (404) y activa (409), con bloqueo compartido. */
async function assertAssignableOrganization(organizationId, transaction) {
  const organization = await Organization.findByPk(organizationId, { transaction, lock: transaction.LOCK.SHARE });
  if (!organization) throw notFound();
  if (!organization.isActive) throw new AppError(409, 'ORGANIZATION_INACTIVE', 'La organización no está activa');
}

/** Fija (organizationId) o elimina (null) la membresía de un usuario dentro de la transacción. */
async function setMembership(userId, organizationId, transaction) {
  const membership = await OrganizationMembership.findOne({ where: { userId }, transaction });
  if (organizationId === null) {
    if (membership) await membership.destroy({ transaction });
    return;
  }
  if (membership) await membership.update({ organizationId }, { transaction });
  else await OrganizationMembership.create({ userId, organizationId }, { transaction });
}

module.exports = {
  assertAssignableOrganization,
  createOrganization,
  getActiveOrganizationId,
  getMembershipOrganization,
  getMembershipOrganizationId,
  getOrganization,
  getOrganizationStatusCounts,
  getActiveOrganization,
  listOrganizations,
  setMembership,
  setOrganizationStatus,
};

/** RF-17: retira la membresía del titular. */
async function eraseOwn(userId, transaction) {
  for (const sql of ['DELETE FROM organization_memberships WHERE user_id = :userId']) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
