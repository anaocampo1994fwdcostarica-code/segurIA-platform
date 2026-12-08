const { createHash } = require('node:crypto');
const { Op } = require('sequelize');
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

// Nombre de descarga en español: el ramo interno no se muestra a la persona usuaria.
const FILE_CATEGORY = { medical: 'medico', auto: 'automovil', life: 'vida', travel: 'viaje', home: 'hogar' };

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
      originalFilename: `poliza-${FILE_CATEGORY[category] ?? 'seguro'}.pdf`,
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

const STALE_PROCESSING_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const inProgress = () => new AppError(409, 'PROCESSING_IN_PROGRESS', 'El documento ya se está procesando');

/** Texto por página de una póliza propia (verifica propiedad e integridad SHA-256). */
async function extractOwnPolicyPages(ctx, documentId) {
  const { buffer } = await readOwnPolicyDocument(ctx, documentId);
  return storage.readPages(buffer);
}

async function assertOwnPolicyDocument(ctx, documentId, options = {}) {
  if (ctx.role !== 'insured') throw notFound();
  const row = await Document.findOne({
    where: { id: documentId, ownerUserId: ctx.userId, classification: 'individual_policy' },
    attributes: ['id'],
    ...options,
  });
  if (!row) throw notFound();
}

async function getReadingJob(ctx, documentId) {
  await assertOwnPolicyDocument(ctx, documentId);
  const job = await DocumentProcessingJob.findOne({ where: { documentId, jobType: 'policy_reading' } });
  return job ? { status: job.status, attempts: job.attempts, lastErrorCode: job.lastErrorCode } : null;
}

/**
 * Reserva la lectura de forma atómica (el bloqueo del documento serializa peticiones).
 * Idempotente: un resultado existente no se reprocesa salvo petición explícita y sin confirmar.
 */
async function claimReadingJob(ctx, documentId, { reprocess = false, now = Date.now() } = {}) {
  return sequelize.transaction(async (transaction) => {
    await assertOwnPolicyDocument(ctx, documentId, { lock: transaction.LOCK.UPDATE, transaction });
    const job = await DocumentProcessingJob.findOne({
      where: { documentId, jobType: 'policy_reading' },
      transaction,
    });
    if (!job) {
      await DocumentProcessingJob.create(
        { documentId, jobType: 'policy_reading', status: 'processing', attempts: 1 },
        { transaction },
      );
      return { claimed: true };
    }
    if (job.status === 'processing' && now - new Date(job.updatedAt).getTime() < STALE_PROCESSING_MS)
      throw inProgress();
    if (job.status === 'succeeded') {
      if (reprocess)
        throw new AppError(409, 'ANALYSIS_ALREADY_CONFIRMED', 'El análisis confirmado no se puede reprocesar');
      return { claimed: false };
    }
    if (job.status === 'needs_review' && !reprocess) return { claimed: false };
    if (job.attempts >= MAX_ATTEMPTS)
      throw new AppError(409, 'PROCESSING_ATTEMPTS_EXCEEDED', 'Se alcanzó el máximo de intentos para este documento');
    // Si había cláusulas pendientes de confirmar, un reanálisis fallido no debe perderlas.
    const hadReview = job.status === 'needs_review';
    await job.update({ status: 'processing', attempts: job.attempts + 1, lastErrorCode: null }, { transaction });
    return { claimed: true, hadReview };
  });
}

/** Bloquea el documento propio dentro de la transacción y devuelve el estado de su lectura. */
async function lockReadingJob(ctx, documentId, transaction) {
  await assertOwnPolicyDocument(ctx, documentId, { lock: transaction.LOCK.UPDATE, transaction });
  const job = await DocumentProcessingJob.findOne({ where: { documentId, jobType: 'policy_reading' }, transaction });
  return job?.status ?? null;
}

/** refundAttempt: una indisponibilidad del proveedor no consume intentos del documento. */
async function finishReadingJob(
  ctx,
  documentId,
  { status, errorCode = null, pageCount, characterCount, refundAttempt = false },
  transaction,
) {
  await assertOwnPolicyDocument(ctx, documentId, { transaction });
  const job = await DocumentProcessingJob.findOne({ where: { documentId, jobType: 'policy_reading' }, transaction });
  if (!job) throw notFound();
  await job.update(
    {
      status,
      lastErrorCode: errorCode,
      ...(pageCount !== undefined && { pageCount, characterCount }),
      ...(refundAttempt && { attempts: Math.max(0, job.attempts - 1) }),
    },
    { transaction },
  );
}

/** Solo metadatos (categoría y fecha) de documentos propios, nunca contenido (DocumentCheck). */
async function getOwnDocumentMetadata(ctx, ids) {
  if (ctx.role !== 'insured') throw notFound();
  const rows = await Document.findAll({
    where: { id: ids, ownerUserId: ctx.userId, classification: 'personal_private' },
    attributes: ['id', 'category', 'createdAt'],
  });
  if (rows.length !== new Set(ids).size) throw notFound();
  return rows.map((row) => ({ id: row.id, category: row.category, createdAt: row.createdAt }));
}

async function exportOwn(ctx) {
  if (ctx.role !== 'insured') throw notFound();
  const rows = await Document.findAll({
    where: { ownerUserId: ctx.userId },
    attributes: [
      'id',
      'classification',
      'category',
      'originalFilename',
      'mimeType',
      'sizeBytes',
      'sha256',
      'status',
      'createdAt',
    ],
    order: [['createdAt', 'ASC']],
  });
  return rows.map((row) => ({
    id: row.id,
    classification: row.classification,
    category: row.category,
    filename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    sha256: row.sha256,
    status: row.status,
    createdAt: row.createdAt,
  }));
}

// Selección de sistema para M12: lecturas terminadas, sin nombres ni contenido de documentos.
async function listFinishedReadingJobs({ since, afterId = null, limit }) {
  const rows = await DocumentProcessingJob.findAll({
    where: {
      jobType: 'policy_reading',
      status: ['needs_review', 'failed'],
      updatedAt: { [Op.gte]: since },
      ...(afterId && { id: { [Op.gt]: afterId } }),
    },
    attributes: ['id', 'updatedAt'],
    include: [
      {
        model: Document,
        as: 'document',
        attributes: ['ownerUserId'],
        where: { classification: 'individual_policy' },
        required: true,
      },
    ],
    order: [['id', 'ASC']],
    limit,
  });
  return rows.map((row) => ({ id: row.id, userId: row.document.ownerUserId, finishedAt: row.updatedAt }));
}

module.exports = {
  listFinishedReadingJobs,
  claimReadingJob,
  extractOwnPolicyPages,
  exportOwn,
  finishReadingJob,
  getOwnDocumentMetadata,
  getReadingJob,
  lockReadingJob,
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

/** RF-17: borra las filas de documentos privados; los archivos se eliminan antes. */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    'DELETE FROM document_processing_jobs WHERE document_id IN (SELECT id FROM documents WHERE owner_user_id = :userId)',
    'DELETE FROM documents WHERE owner_user_id = :userId',
  ]) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;

/** RF-17: claves de los archivos privados del titular (los institucionales no tienen propietario). */
async function listOwnStorageKeys(userId) {
  const [rows] = await sequelize.query('SELECT storage_key FROM documents WHERE owner_user_id = :userId', {
    replacements: { userId },
  });
  return rows.map((row) => row.storage_key);
}
module.exports.listOwnStorageKeys = listOwnStorageKeys;
