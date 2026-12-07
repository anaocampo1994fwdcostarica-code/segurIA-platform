const { createHash } = require('node:crypto');
const { sequelize, Document, DocumentProcessingJob } = require('../../database/models');
const { ACTIONS, assertAccess } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const storage = require('./document-storage.service');
const organizations = require('../organizations/organization.service');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
function scope(ctx) {
  if (ctx.role === 'insured') return { ownerUserId: ctx.userId };
  if (ctx.role === 'insurer_manager' && ctx.organizationId) return { organizationId: ctx.organizationId };
  throw notFound();
}
function serialize(row) {
  return {
    id: row.id,
    classification: row.classification,
    category: row.category,
    filename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    sha256: row.sha256,
    status: row.status,
    processingStatus: row.processingJob?.status ?? null,
    createdAt: row.createdAt,
  };
}

async function list(ctx) {
  const rows = await Document.findAll({
    where: scope(ctx),
    include: [
      { model: DocumentProcessingJob, as: 'processingJob', attributes: ['status', 'pageCount', 'characterCount'] },
    ],
    order: [['createdAt', 'DESC']],
    limit: 200,
  });
  return rows.map(serialize);
}

async function upload(ctx, { category, file }) {
  if (!file) throw new AppError(400, 'INVALID_DOCUMENT', 'Adjunte un archivo PDF');
  const institutional = ctx.role === 'insurer_manager';
  const validCategory = institutional ? category === 'institutional' : category === 'personal_private';
  if (!validCategory || (institutional && !ctx.organizationId)) throw notFound();
  const fileInfo = storage.validatePdfUpload(file);
  const pdf = await storage.inspectPdf(file);
  const key = await storage.put(file);
  try {
    const row = await sequelize.transaction(async (transaction) => {
      if (institutional && !(await organizations.getActiveOrganization(ctx.organizationId, { transaction })))
        throw notFound();
      const document = institutional
        ? await createInstitutionalDocument(ctx, { ...fileInfo, pdf, key }, transaction)
        : await createPrivateDocument(ctx, { ...fileInfo, pdf, key }, transaction);
      return document;
    });
    return serialize(row);
  } catch (error) {
    await storage.remove(key).catch(() => {});
    throw error;
  }
}

async function createPrivateDocument(ctx, prepared, transaction) {
  return createDocument(
    {
      classification: 'personal_private',
      organizationId: null,
      ownerUserId: ctx.userId,
      category: 'personal_private',
      filename: 'personal_private.pdf',
      uploadedByUserId: ctx.userId,
    },
    prepared,
    transaction,
  );
}

async function createInstitutionalDocument(ctx, prepared, transaction) {
  if (ctx.role !== 'insurer_manager' || !ctx.organizationId) throw notFound();
  const organization = await organizations.getActiveOrganization(ctx.organizationId, { transaction });
  if (!organization) throw notFound();
  return createDocument(
    {
      classification: 'institutional_document',
      organizationId: ctx.organizationId,
      ownerUserId: null,
      category: 'institutional',
      filename: 'institutional.pdf',
      uploadedByUserId: ctx.userId,
    },
    prepared,
    transaction,
  );
}

async function createDocument(scopeData, prepared, transaction) {
  const document = await Document.create(
    {
      ...scopeData,
      storageKey: prepared.key,
      originalFilename: scopeData.filename,
      mimeType: 'application/pdf',
      sizeBytes: prepared.size,
      sha256: prepared.sha256,
      status: prepared.pdf.status === 'needs_review' ? 'needs_review' : 'ready',
    },
    { transaction },
  );
  await DocumentProcessingJob.create(
    {
      documentId: document.id,
      jobType: 'text_extraction',
      status: prepared.pdf.status,
      attempts: 1,
      pageCount: prepared.pdf.pageCount,
      characterCount: prepared.pdf.characterCount,
      lastErrorCode: prepared.pdf.status === 'needs_review' ? 'NO_EXTRACTABLE_TEXT' : null,
    },
    { transaction },
  );
  return document;
}

async function preparePdf(file) {
  const fileInfo = storage.validatePdfUpload(file);
  const pdf = await storage.inspectPdf(file);
  const key = await storage.put(file);
  return { ...fileInfo, pdf, key };
}

async function createPolicyDocument(ctx, category, prepared, transaction) {
  const document = await Document.create(
    {
      classification: 'individual_policy',
      ownerUserId: ctx.userId,
      organizationId: null,
      category,
      storageKey: prepared.key,
      originalFilename: `${category}-poliza.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: prepared.size,
      sha256: prepared.sha256,
      uploadedByUserId: ctx.userId,
      status: prepared.pdf.status === 'needs_review' ? 'needs_review' : 'ready',
    },
    { transaction },
  );
  await DocumentProcessingJob.create(
    {
      documentId: document.id,
      jobType: 'text_extraction',
      status: prepared.pdf.status,
      attempts: 1,
      pageCount: prepared.pdf.pageCount,
      characterCount: prepared.pdf.characterCount,
      lastErrorCode: prepared.pdf.status === 'needs_review' ? 'NO_EXTRACTABLE_TEXT' : null,
    },
    { transaction },
  );
  return document;
}

async function readOwnPolicyDocument(ctx, documentId) {
  if (ctx.role !== 'insured') throw notFound();
  const row = await Document.findOne({
    where: { id: documentId, ownerUserId: ctx.userId, classification: 'individual_policy' },
  });
  if (!row) throw notFound();
  assertAccess(ctx, ACTIONS.READ, {
    classification: row.classification,
    ownerUserId: row.ownerUserId,
    organizationId: null,
  });
  const buffer = await storage.read(row.storageKey);
  if (createHash('sha256').update(buffer).digest('hex') !== row.sha256)
    throw new AppError(500, 'DOCUMENT_INTEGRITY_ERROR', 'No se pudo validar el documento');
  return { buffer, filename: row.originalFilename };
}

async function readInstitutionalDocument(ctx, documentId, { published = false } = {}) {
  if (!['insured', 'insurer_manager'].includes(ctx.role)) throw notFound();
  const row = await Document.findOne({ where: { id: documentId, classification: 'institutional_document' } });
  if (!row) throw notFound();
  assertAccess(ctx, ACTIONS.READ, {
    classification: row.classification,
    organizationId: row.organizationId,
    published,
  });
  const buffer = await storage.read(row.storageKey);
  if (createHash('sha256').update(buffer).digest('hex') !== row.sha256)
    throw new AppError(500, 'DOCUMENT_INTEGRITY_ERROR', 'No se pudo validar el documento');
  return { buffer, filename: row.originalFilename };
}

async function download(ctx, documentId) {
  const row = await Document.findOne({ where: { id: documentId, ...scope(ctx) } });
  if (!row) throw notFound();
  assertAccess(ctx, ACTIONS.READ, {
    classification: row.classification,
    ownerUserId: row.ownerUserId,
    organizationId: row.organizationId,
    published: false,
  });
  const buffer = await storage.read(row.storageKey);
  if (createHash('sha256').update(buffer).digest('hex') !== row.sha256)
    throw new AppError(500, 'DOCUMENT_INTEGRITY_ERROR', 'No se pudo validar el documento');
  return { buffer, filename: row.originalFilename };
}

module.exports = {
  createPolicyDocument,
  createInstitutionalDocument,
  download,
  list,
  preparePdf,
  readOwnPolicyDocument,
  readInstitutionalDocument,
  createPrivateDocument,
  removePreparedFile: storage.remove,
  upload,
};
