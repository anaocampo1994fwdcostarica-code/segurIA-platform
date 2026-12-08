const { Op } = require('sequelize');
const {
  sequelize,
  ClaimRequirement,
  ClaimReceipt,
  ClaimTracking,
  ClaimTrackingDocument,
  ClaimTrackingStep,
} = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const policies = require('../insurance-policies/policy.service');
const clauses = require('../insurance-policies/clause.service');
const documents = require('../document-management/document.service');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const TRANSITIONS = Object.freeze({
  draft: ['submitted', 'closed'],
  submitted: ['in_review', 'information_required', 'approved', 'partially_approved', 'rejected', 'closed'],
  in_review: ['information_required', 'approved', 'partially_approved', 'rejected', 'closed'],
  information_required: ['submitted', 'in_review', 'approved', 'partially_approved', 'rejected', 'closed'],
  approved: ['paid', 'closed'],
  partially_approved: ['paid', 'closed'],
  rejected: ['closed'],
  paid: ['closed'],
  closed: [],
});
const serializeReceipt = (row) => ({
  id: row.id,
  amount: row.amount,
  currency: row.currency,
  receivedOn: row.receivedOn,
  reference: row.reference,
  createdAt: row.createdAt,
});
const serializeRequirement = (row) => ({
  id: row.id,
  sourceClauseId: row.sourceClauseId,
  title: row.title,
  description: row.description,
  fulfilled: row.isFulfilled,
  fulfilledAt: row.fulfilledAt,
});
const serializeStep = (row) => ({
  id: row.id,
  fromStatus: row.fromStatus,
  toStatus: row.toStatus,
  note: row.note,
  occurredAt: row.occurredAt,
});
function daysUntil(date) {
  if (!date) return null;
  return Math.ceil(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)) / 86400000,
  );
}
function serialize(row) {
  const deadlineDays = daysUntil(row.nextDeadline);
  return {
    id: row.id,
    policyId: row.policyId,
    policyType: row.insuranceType,
    claimType: row.claimType,
    title: row.title,
    description: row.description,
    status: row.status,
    eventDate: row.eventDate,
    submittedAt: row.submittedAt,
    nextDeadline: row.nextDeadline,
    deadlineDays,
    deadlineStatus:
      deadlineDays === null ? 'none' : deadlineDays < 0 ? 'overdue' : deadlineDays <= 7 ? 'upcoming' : 'scheduled',
    amountRequested: row.amountRequested,
    amountApproved: row.amountApproved,
    amountReceived: row.amountReceived,
    currency: row.currency,
    externalReference: row.externalReference,
    requirements: row.requirements?.map(serializeRequirement) ?? [],
    documents:
      row.documents?.map((item) => ({
        id: item.id,
        category: item.category,
        filename: item.originalFilename,
        sizeBytes: Number(item.sizeBytes),
        sha256: item.sha256,
        createdAt: item.createdAt,
      })) ?? [],
    receipts: row.receipts?.map(serializeReceipt) ?? [],
    history: row.history?.map(serializeStep) ?? [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
function includes({ detail = false } = {}) {
  return [
    { association: ClaimTracking.associations.requirements, separate: true, order: [['createdAt', 'ASC']] },
    {
      association: ClaimTracking.associations.documents,
      attributes: ['id', 'category', 'originalFilename', 'sizeBytes', 'sha256', 'createdAt'],
      through: { attributes: [] },
    },
    ...(detail
      ? [
          {
            association: ClaimTracking.associations.receipts,
            separate: true,
            order: [
              ['receivedOn', 'ASC'],
              ['createdAt', 'ASC'],
            ],
          },
          {
            association: ClaimTracking.associations.history,
            separate: true,
            order: [
              ['occurredAt', 'ASC'],
              ['id', 'ASC'],
            ],
          },
        ]
      : []),
  ];
}
async function findOwn(ctx, id, { detail = false, transaction } = {}) {
  const row = await ClaimTracking.findOne({
    where: { id, ...ownerScope(ctx) },
    include: includes({ detail }),
    transaction,
  });
  if (!row) throw notFound();
  return row;
}
async function list(ctx, filter = {}) {
  const where = { ...ownerScope(ctx) };
  for (const key of ['status', 'claimType', 'policyId', 'currency']) if (filter[key]) where[key] = filter[key];
  if (filter.from || filter.to)
    where.eventDate = { ...(filter.from && { [Op.gte]: filter.from }), ...(filter.to && { [Op.lte]: filter.to }) };
  if (filter.q) {
    const q = `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`;
    where[Op.or] = [{ title: { [Op.iLike]: q } }, { externalReference: { [Op.iLike]: q } }];
  }
  const rows = await ClaimTracking.findAll({ where, include: includes(), order: [['updatedAt', 'DESC']], limit: 200 });
  return rows.map(serialize);
}
async function findLatestForPolicy(ctx, policyId) {
  const row = await ClaimTracking.findOne({
    where: { ...ownerScope(ctx), policyId, status: { [Op.not]: 'closed' } },
    order: [['updatedAt', 'DESC']],
    attributes: ['id'],
  });
  return row ? row.id : null;
}
async function get(ctx, id) {
  return serialize(await findOwn(ctx, id, { detail: true }));
}
async function appendStep(row, ctx, fromStatus, toStatus, note, transaction) {
  await ClaimTrackingStep.create(
    {
      claimTrackingId: row.id,
      actorUserId: ctx.userId,
      fromStatus,
      toStatus,
      note: note || null,
      occurredAt: new Date(),
    },
    { transaction },
  );
}
async function create(ctx, input) {
  const policy = await policies.getOwnPolicyReference(ctx, input.policyId);
  if (policy.currency && policy.currency !== input.currency)
    throw new AppError(400, 'CURRENCY_MISMATCH', 'La moneda debe coincidir con la póliza asociada');
  const requirements = policy.activeVersionId
    ? (await clauses.listForVersion(ctx, policy.id, policy.activeVersionId)).filter(
        (item) => item.confirmed && item.clauseType === 'requirement',
      )
    : [];
  const row = await sequelize.transaction(async (transaction) => {
    const claim = await ClaimTracking.create(
      {
        ...ownerScope(ctx),
        policyId: policy.id,
        claimType: input.claimType,
        insuranceType: policy.policyType,
        title: input.title,
        description: input.description || null,
        status: 'draft',
        eventDate: input.eventDate,
        nextDeadline: input.nextDeadline || null,
        amountRequested: input.amountRequested,
        amountApproved: null,
        amountReceived: '0.00',
        currency: input.currency,
        externalReference: input.externalReference || null,
      },
      { transaction },
    );
    await ClaimTrackingStep.create(
      {
        claimTrackingId: claim.id,
        actorUserId: ctx.userId,
        fromStatus: null,
        toStatus: 'draft',
        note: input.note || 'Se creó el seguimiento personal.',
        occurredAt: new Date(),
      },
      { transaction },
    );
    for (const requirement of requirements)
      await ClaimRequirement.create(
        {
          claimTrackingId: claim.id,
          sourceClauseId: requirement.id,
          title: requirement.title,
          description: requirement.quote,
        },
        { transaction },
      );
    return claim;
  });
  return get(ctx, row.id);
}
function toMinor(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
function fromMinor(cents) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}
async function update(ctx, id, input) {
  return sequelize.transaction(async (transaction) => {
    const row = await ClaimTracking.findOne({
      where: { id, ...ownerScope(ctx) },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw notFound();
    const changes = { ...input };
    delete changes.note;
    const eventDate = changes.eventDate ?? row.eventDate;
    if (changes.nextDeadline && changes.nextDeadline < eventDate) {
      throw new AppError(400, 'INVALID_DEADLINE', 'La fecha de seguimiento no puede preceder al evento');
    }
    if (changes.status && changes.status !== row.status && !TRANSITIONS[row.status].includes(changes.status))
      throw new AppError(409, 'INVALID_CLAIM_TRANSITION', 'El cambio de estado no es válido');
    const approvedAmount = changes.amountApproved ?? row.amountApproved;
    if (changes.amountApproved === null && toMinor(row.amountReceived) > 0n)
      throw new AppError(
        400,
        'INVALID_APPROVED_AMOUNT',
        'No puede borrar el monto aprobado después de registrar pagos',
      );
    if (changes.amountApproved === null && ['approved', 'partially_approved', 'paid'].includes(row.status))
      throw new AppError(400, 'APPROVED_AMOUNT_REQUIRED', 'El estado requiere conservar el monto aprobado');
    if (['approved', 'partially_approved', 'paid'].includes(changes.status) && !approvedAmount)
      throw new AppError(400, 'APPROVED_AMOUNT_REQUIRED', 'Registre el monto aprobado antes de ese estado');
    if (changes.amountApproved !== undefined && changes.amountApproved !== null) {
      const requested = toMinor(row.amountRequested);
      const approved = toMinor(changes.amountApproved);
      if (approved > requested || toMinor(row.amountReceived) > approved)
        throw new AppError(
          400,
          'INVALID_APPROVED_AMOUNT',
          'El monto aprobado no puede superar el solicitado ni lo recibido',
        );
    }
    if (changes.status === 'paid' && toMinor(row.amountReceived) < toMinor(approvedAmount || '0'))
      throw new AppError(409, 'CLAIM_NOT_FULLY_RECEIVED', 'El monto aprobado todavía no se ha recibido por completo');
    const previous = row.status;
    if (changes.status === 'submitted' && !row.submittedAt) changes.submittedAt = new Date();
    await row.update(changes, { transaction });
    if (Object.keys(changes).length)
      await appendStep(
        row,
        ctx,
        previous,
        row.status,
        input.note || 'Se actualizaron los datos del seguimiento.',
        transaction,
      );
    return serialize(await findOwn(ctx, row.id, { detail: true, transaction }));
  });
}
async function setRequirement(ctx, claimId, requirementId, fulfilled) {
  return sequelize.transaction(async (transaction) => {
    const claim = await ClaimTracking.findOne({
      where: { id: claimId, ...ownerScope(ctx) },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!claim) throw notFound();
    const requirement = await ClaimRequirement.findOne({
      where: { id: requirementId, claimTrackingId: claim.id },
      transaction,
    });
    if (!requirement) throw notFound();
    if (requirement.isFulfilled !== fulfilled) {
      await requirement.update({ isFulfilled: fulfilled, fulfilledAt: fulfilled ? new Date() : null }, { transaction });
      await appendStep(
        claim,
        ctx,
        claim.status,
        claim.status,
        fulfilled ? 'Se marcó un requisito como reunido.' : 'Se reabrió un requisito pendiente.',
        transaction,
      );
    }
    return serialize(await findOwn(ctx, claim.id, { detail: true, transaction }));
  });
}
async function attachDocument(ctx, claimId, documentId) {
  const claim = await findOwn(ctx, claimId);
  await documents.getOwnDocumentMetadata(ctx, [documentId]);
  await sequelize.transaction(async (transaction) => {
    // Sin findOrCreate: Sequelize crea una función temporal y el rol de aplicación no tiene ese
    // permiso (500). El bloqueo del trámite serializa adjuntos simultáneos del mismo documento.
    await ClaimTracking.findByPk(claim.id, { attributes: ['id'], lock: transaction.LOCK.UPDATE, transaction });
    const existing = await ClaimTrackingDocument.findOne({
      where: { claimTrackingId: claim.id, documentId },
      transaction,
    });
    const created = !existing;
    if (created)
      await ClaimTrackingDocument.create(
        { claimTrackingId: claim.id, documentId, attachedByUserId: ctx.userId },
        { transaction },
      );
    if (created)
      await ClaimTrackingStep.create(
        {
          claimTrackingId: claim.id,
          actorUserId: ctx.userId,
          fromStatus: claim.status,
          toStatus: claim.status,
          note: 'Se asoció un documento privado al seguimiento.',
          occurredAt: new Date(),
        },
        { transaction },
      );
  });
  return get(ctx, claimId);
}

async function aggregateReceipts(ctx, { from, to, currency, policyId, monthly = false } = {}) {
  const where = {
    ...(from || to ? { receivedOn: { ...(from && { [Op.gte]: from }), ...(to && { [Op.lte]: to }) } } : {}),
    ...(currency && { currency }),
  };
  const claimWhere = { ...ownerScope(ctx), ...(policyId && { policyId }) };
  const month = require('sequelize').fn(
    'to_char',
    require('sequelize').fn('date_trunc', 'month', require('sequelize').col('ClaimReceipt.received_on')),
    'YYYY-MM',
  );
  const receiptCurrency = require('sequelize').col('ClaimReceipt.currency');
  const receiptAmount = require('sequelize').col('ClaimReceipt.amount');
  const attributes = monthly
    ? [
        [receiptCurrency, 'currency'],
        [month, 'month'],
        [require('sequelize').fn('SUM', receiptAmount), 'total'],
      ]
    : [
        [receiptCurrency, 'currency'],
        [require('sequelize').fn('SUM', receiptAmount), 'total'],
      ];
  return ClaimReceipt.findAll({
    where,
    attributes,
    include: [{ association: ClaimReceipt.associations.claim, where: claimWhere, attributes: [], required: true }],
    group: monthly ? [receiptCurrency, month] : [receiptCurrency],
    order: monthly
      ? [
          [month, 'ASC'],
          [receiptCurrency, 'ASC'],
        ]
      : [[receiptCurrency, 'ASC']],
    raw: true,
  });
}
async function addReceipt(ctx, claimId, input) {
  return sequelize.transaction(async (transaction) => {
    const row = await ClaimTracking.findOne({
      where: { id: claimId, ...ownerScope(ctx) },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw notFound();
    if (!row.amountApproved || !['approved', 'partially_approved', 'paid'].includes(row.status))
      throw new AppError(409, 'CLAIM_NOT_APPROVED', 'Solo puede registrar pagos de un monto aprobado');
    const received = toMinor(row.amountReceived);
    const approved = toMinor(row.amountApproved);
    const next = received + toMinor(input.amount);
    if (next > approved)
      throw new AppError(400, 'RECEIPT_EXCEEDS_APPROVED', 'El acumulado recibido supera el monto aprobado');
    await ClaimReceipt.create(
      {
        claimTrackingId: row.id,
        amount: input.amount,
        currency: row.currency,
        receivedOn: input.receivedOn,
        reference: input.reference || null,
        recordedByUserId: ctx.userId,
      },
      { transaction },
    );
    const previous = row.status;
    const paid = next === approved;
    await row.update({ amountReceived: fromMinor(next), status: paid ? 'paid' : row.status }, { transaction });
    await appendStep(
      row,
      ctx,
      previous,
      row.status,
      `Se registró un pago recibido de ${input.amount} ${row.currency}.`,
      transaction,
    );
    return serialize(await findOwn(ctx, row.id, { detail: true, transaction }));
  });
}

async function exportOwn(ctx) {
  const rows = await ClaimTracking.findAll({
    where: ownerScope(ctx),
    attributes: ['id'],
    order: [['createdAt', 'ASC']],
  });
  return Promise.all(rows.map((row) => get(ctx, row.id)));
}

// Selección de sistema para M12: solo identificadores, titular y fecha. Nunca en rutas de usuario.
async function listUpcomingDeadlines({ from, to, afterId = null, limit }) {
  const rows = await ClaimTracking.findAll({
    where: {
      nextDeadline: { [Op.between]: [from, to] },
      status: { [Op.notIn]: ['rejected', 'paid', 'closed'] },
      ...(afterId && { id: { [Op.gt]: afterId } }),
    },
    attributes: ['id', 'userId', 'nextDeadline'],
    order: [['id', 'ASC']],
    limit,
  });
  return rows.map((row) => ({ id: row.id, userId: row.userId, date: row.nextDeadline }));
}

module.exports = {
  listUpcomingDeadlines,
  TRANSITIONS,
  addReceipt,
  aggregateReceipts,
  attachDocument,
  create,
  exportOwn,
  findLatestForPolicy,
  get,
  list,
  setRequirement,
  update,
};

/** RF-17: borra los trámites del titular en orden de dependencias. */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    'DELETE FROM claim_tracking_documents WHERE claim_tracking_id IN (SELECT id FROM claim_trackings WHERE user_id = :userId)',
    'DELETE FROM claim_receipts WHERE claim_tracking_id IN (SELECT id FROM claim_trackings WHERE user_id = :userId)',
    'DELETE FROM claim_requirements WHERE claim_tracking_id IN (SELECT id FROM claim_trackings WHERE user_id = :userId)',
    'DELETE FROM claim_tracking_steps WHERE claim_tracking_id IN (SELECT id FROM claim_trackings WHERE user_id = :userId)',
    'DELETE FROM claim_trackings WHERE user_id = :userId',
  ]) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
