const { UniqueConstraintError } = require('sequelize');
const { BenefitUsage, sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { encryptJson, decryptJson } = require('../../shared/crypto/field-crypto');
const benefits = require('./benefit.service');
const contractResolution = require('./contract-resolution.service');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const scope = (ctx, policyId, benefitId) => ({ ownerUserId: ctx.userId, policyId, benefitId, deletedAt: null });
const privateFields = (input) => ({
  providerEncrypted: input.provider ? encryptJson(input.provider) : null,
  notesEncrypted: input.notes ? encryptJson(input.notes) : null,
});
function serialize(row) {
  const { providerEncrypted, notesEncrypted, ...publicFields } = row.toJSON();
  return {
    ...publicFields,
    provider: providerEncrypted ? decryptJson(providerEncrypted) : null,
    notes: notesEncrypted ? decryptJson(notesEncrypted) : null,
  };
}

async function assertContracted(ctx, policyId, benefitId, usedOn) {
  const sources = await contractResolution.resolve(ctx, policyId, usedOn);
  const records = await benefits.list(ctx, policyId);
  const entry = benefits.resolveBenefits(records, sources, usedOn).find((item) => item.contracted?.id === benefitId);
  if (!entry || entry.status !== 'contracted_documented')
    throw new AppError(
      409,
      'BENEFIT_NOT_CONFIRMED',
      'No hay evidencia contractual confirmada para este beneficio y fecha',
    );
  return entry.contracted;
}

async function list(ctx, policyId, benefitId) {
  const rows = await benefits.list(ctx, policyId);
  if (!rows.some((item) => item.id === benefitId && item.selectionState === 'contracted')) throw missing();
  return (
    await BenefitUsage.findAll({
      where: scope(ctx, policyId, benefitId),
      order: [
        ['usedOn', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    })
  ).map(serialize);
}

async function create(ctx, policyId, benefitId, input) {
  await assertContracted(ctx, policyId, benefitId, input.usedOn);
  try {
    const { provider, notes, ...fields } = input;
    const row = await BenefitUsage.create({
      ...fields,
      ...privateFields({ provider, notes }),
      policyId,
      benefitId,
      ownerUserId: ctx.userId,
    });
    return serialize(row);
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'USAGE_ALREADY_RECORDED', 'Este uso ya fue registrado');
    throw error;
  }
}

async function update(ctx, policyId, benefitId, usageId, input) {
  return sequelize.transaction(async (transaction) => {
    const row = await BenefitUsage.findOne({
      where: { ...scope(ctx, policyId, benefitId), id: usageId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw missing();
    await assertContracted(ctx, policyId, benefitId, input.usedOn);
    const { provider, notes, ...fields } = input;
    await row.update(
      {
        ...fields,
        amountPaid: input.amountPaid ?? null,
        currency: input.currency ?? null,
        ...privateFields({ provider, notes }),
      },
      { transaction },
    );
    return serialize(row);
  });
}

async function remove(ctx, policyId, benefitId, usageId) {
  return sequelize.transaction(async (transaction) => {
    const row = await BenefitUsage.findOne({
      where: { ...scope(ctx, policyId, benefitId), id: usageId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw missing();
    await row.update({ deletedAt: new Date() }, { transaction });
  });
}

module.exports = { list, create, update, remove };
