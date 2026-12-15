const { sequelize, Policy, PolicyContractDocument, PolicyContractClause } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const documents = require('../document-management/document.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const serialize = (row) => ({
  id: row.id,
  policyId: row.policyId,
  documentId: row.documentId,
  legacyVersionId: row.legacyVersionId,
  documentType: row.documentType,
  versionLabel: row.versionLabel,
  issuedOn: row.issuedOn,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
  incorporatedAt: row.incorporatedAt,
  sourceType: row.sourceType,
  extractionStatus: row.extractionStatus,
  confirmationStatus: row.confirmationStatus,
  confirmationPage: row.confirmationPage,
  confirmationQuote: row.confirmationQuote,
  confirmedAt: row.confirmedAt,
  modifiesDocumentId: row.modifiesDocumentId,
  relationNote: row.relationNote,
  affectedClauseIds: row.affectedClauseIds,
  createdAt: row.createdAt,
  affectedBenefitKeys: row.affectedBenefitKeys,
  document: row.document
    ? {
        id: row.document.id,
        filename: row.document.originalFilename,
        mimeType: row.document.mimeType,
        sha256: row.document.sha256,
        status: row.document.status,
      }
    : undefined,
});

async function assertPolicy(ctx, policyId, transaction) {
  const row = await Policy.findOne({
    where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
    attributes: ['id', 'policyType'],
    transaction,
    ...(transaction && { lock: transaction.LOCK.UPDATE }),
  });
  if (!row) throw missing();
  return row;
}

async function list(ctx, policyId) {
  await assertPolicy(ctx, policyId);
  const rows = await PolicyContractDocument.findAll({
    where: { policyId, ownerUserId: ctx.userId },
    include: [
      {
        association: PolicyContractDocument.associations.document,
        attributes: ['id', 'originalFilename', 'mimeType', 'sha256', 'status'],
      },
    ],
    order: [
      ['incorporatedAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  return rows.map(serialize);
}

async function add(ctx, policyId, input, file) {
  if (!file && !input.documentId) throw new AppError(400, 'DOCUMENT_REQUIRED', 'Adjunte o seleccione un PDF');
  if (file && input.documentId) throw new AppError(400, 'AMBIGUOUS_DOCUMENT', 'Seleccione una sola fuente');
  const prepared = file ? await documents.preparePdf(file) : null;
  try {
    const row = await sequelize.transaction(async (transaction) => {
      const policy = await assertPolicy(ctx, policyId, transaction);
      const [library] = input.documentId ? await documents.getOwnDocumentMetadata(ctx, [input.documentId]) : [];
      if (library && library.mimeType !== 'application/pdf')
        throw new AppError(400, 'PDF_REQUIRED', 'El documento contractual debe ser PDF');
      const doc = prepared
        ? await documents.createPolicyDocument(ctx, policy.policyType, prepared, transaction)
        : library;
      if (
        library &&
        (await PolicyContractDocument.findOne({
          where: { policyId, ownerUserId: ctx.userId, documentId: doc.id },
          transaction,
        }))
      )
        throw new AppError(409, 'DOCUMENT_ALREADY_LINKED', 'El documento ya pertenece al expediente contractual');
      if (input.modifiesDocumentId) {
        const parent = await PolicyContractDocument.findOne({
          where: { id: input.modifiesDocumentId, policyId, ownerUserId: ctx.userId },
          transaction,
        });
        if (!parent) throw missing();
        if (input.affectedClauseIds?.length) {
          const count = await PolicyContractClause.count({
            where: {
              id: input.affectedClauseIds,
              sourceContractDocumentId: parent.id,
              policyId,
              ownerUserId: ctx.userId,
            },
            transaction,
          });
          if (count !== new Set(input.affectedClauseIds).size) throw missing();
        }
      }
      if (!input.modifiesDocumentId && input.affectedClauseIds?.length)
        throw new AppError(400, 'MODIFIED_DOCUMENT_REQUIRED', 'Indique el documento modificado');
      const contractDocument = await PolicyContractDocument.create(
        {
          policyId,
          ownerUserId: ctx.userId,
          documentId: doc.id,
          documentType: input.documentType,
          versionLabel: input.versionLabel ?? null,
          issuedOn: input.issuedOn ?? null,
          effectiveFrom: input.effectiveFrom ?? null,
          effectiveTo: input.effectiveTo ?? null,
          sourceType: prepared ? 'holder_upload' : 'holder_library',
          extractionStatus:
            (prepared ? prepared.pdf.status : library.processingStatus) === 'succeeded'
              ? 'extracted'
              : (prepared?.pdf.status ?? library.processingStatus ?? 'pending'),
          confirmationStatus: 'unconfirmed',
          modifiesDocumentId: input.modifiesDocumentId ?? null,
          relationNote: input.relationNote ?? null,
          affectedBenefitKeys: input.affectedBenefitKeys ?? [],
          affectedClauseIds: input.affectedClauseIds ?? [],
        },
        { transaction },
      );
      await agentMemory.invalidateForPolicy(ctx, policyId, transaction);
      return contractDocument;
    });
    return serialize(row);
  } catch (error) {
    if (prepared) await documents.removePreparedFile(prepared.key).catch(() => {});
    throw error;
  }
}

async function confirm(ctx, policyId, contractDocumentId, input) {
  await assertPolicy(ctx, policyId);
  const row = await PolicyContractDocument.findOne({
    where: { id: contractDocumentId, policyId, ownerUserId: ctx.userId },
  });
  if (!row) throw missing();
  if (row.documentType === 'unclassified')
    throw new AppError(409, 'DOCUMENT_TYPE_REQUIRED', 'Clasifique el documento antes de confirmarlo');
  const extracted = await documents.extractOwnDocumentPages(ctx, row.documentId);
  const page = extracted.pages.find((item) => item.pageNumber === input.pageNumber);
  const normalize = (value) => String(value).replace(/\s+/g, ' ').trim();
  if (!page?.text || !normalize(page.text).includes(normalize(input.quote)))
    throw new AppError(400, 'QUOTE_NOT_VERIFIED', 'La cita no coincide con la página');
  const confirmed = await sequelize.transaction(async (transaction) => {
    const locked = await PolicyContractDocument.findOne({
      where: { id: contractDocumentId, policyId, ownerUserId: ctx.userId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!locked) throw missing();
    if (locked.confirmationStatus === 'confirmed')
      throw new AppError(409, 'DOCUMENT_ALREADY_CONFIRMED', 'El documento ya fue confirmado');
    await locked.update(
      {
        confirmationStatus: 'confirmed',
        confirmationPage: input.pageNumber,
        confirmationQuote: input.quote,
        confirmedByUserId: ctx.userId,
        confirmedAt: new Date(),
      },
      { transaction },
    );
    await agentMemory.invalidateForPolicy(ctx, policyId, transaction);
    return locked;
  });
  return serialize(confirmed);
}

module.exports = { add, confirm, list };
