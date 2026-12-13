const { createHash } = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, Document, DocumentConsolidation, DocumentProcessingJob } = require('../../database/models');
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

/** Prepara los originales de un expediente; las imágenes conservan sus bytes y EXIF. */
async function prepareClaimFiles(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > 2)
    throw new AppError(400, 'INVALID_DOCUMENT_BATCH', 'Seleccione entre 1 y 2 archivos por carga');
  let totalBytes = 0;
  const prepared = [];
  for (const file of files) {
    const info = storage.validateClaimUpload(file);
    totalBytes += info.size;
    if (totalBytes > 30 * 1024 * 1024)
      throw new AppError(413, 'DOCUMENT_BATCH_TOO_LARGE', 'La carga conjunta supera 30 MB');
    let pdf = null;
    if (file.mimetype === 'application/pdf') {
      pdf = await storage.inspectPdf(file);
      try {
        const { PDFDocument } = require('pdf-lib');
        const parsed = await PDFDocument.load(file.buffer, { updateMetadata: false, throwOnInvalidObject: true });
        if (parsed.getPageCount() !== pdf.pageCount) throw new Error('page_count_mismatch');
      } catch {
        throw new AppError(400, 'INVALID_PDF_CONTENT', 'El PDF está dañado, protegido o no se puede incorporar');
      }
    }
    if (info.image) {
      try {
        const { PDFDocument } = require('pdf-lib');
        const verifier = await PDFDocument.create();
        // pdf-lib ignora el byteOffset de un Buffer del pool de Node: se verifica una copia propia.
        const own = new Uint8Array(file.buffer);
        if (file.mimetype === 'image/png') await verifier.embedPng(own);
        else await verifier.embedJpg(own);
      } catch {
        throw new AppError(400, 'INVALID_IMAGE_CONTENT', 'La imagen está dañada o no se puede incorporar');
      }
    }
    prepared.push({ file, ...info, pdf });
  }
  return prepared;
}

async function storeClaimFiles(prepared) {
  const stored = [];
  try {
    for (const item of prepared) stored.push({ key: await storage.put(item.file) });
    return stored;
  } catch (error) {
    await Promise.all(stored.map(({ key }) => storage.remove(key).catch(() => {})));
    throw error;
  }
}

/** Crea metadatos de originales privados dentro de la transacción de M07. */
async function createClaimDocuments(ctx, prepared, stored, transaction) {
  if (ctx.role !== 'insured' || prepared.length !== stored.length) throw notFound();
  const rows = [];
  for (let index = 0; index < prepared.length; index += 1) {
    const item = prepared[index];
    const id = require('node:crypto').randomUUID();
    const extension = item.extension;
    const row = await Document.create(
      {
        id,
        classification: 'personal_private',
        organizationId: null,
        ownerUserId: ctx.userId,
        category: 'personal_private',
        storageKey: stored[index].key,
        // El nombre suministrado por el dispositivo puede incluir datos sensibles; no se persiste.
        originalFilename: `documento-${id.slice(0, 8)}.${extension}`,
        mimeType: item.mimeType,
        sizeBytes: item.size,
        sha256: item.sha256,
        uploadedByUserId: ctx.userId,
        status: item.pdf?.status === 'needs_review' ? 'needs_review' : 'ready',
      },
      { transaction },
    );
    if (item.pdf)
      await DocumentProcessingJob.create(
        {
          documentId: row.id,
          jobType: 'text_extraction',
          status: item.pdf.status,
          attempts: 1,
          pageCount: item.pdf.pageCount,
          characterCount: item.pdf.characterCount,
          lastErrorCode: item.pdf.status === 'needs_review' ? 'NO_EXTRACTABLE_TEXT' : null,
        },
        { transaction },
      );
    rows.push(row);
  }
  return rows;
}

async function createGeneratedPdf(ctx, file, transaction) {
  if (ctx.role !== 'insured') throw notFound();
  const fileInfo = storage.validatePdfUpload(file);
  const pdf = await storage.inspectPdf(file);
  const key = await storage.put(file);
  try {
    const row = await Document.create(
      {
        classification: 'personal_private',
        organizationId: null,
        ownerUserId: ctx.userId,
        category: 'personal_private',
        storageKey: key,
        originalFilename: `expediente-${new Date().toISOString().slice(0, 10)}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: fileInfo.size,
        sha256: fileInfo.sha256,
        uploadedByUserId: ctx.userId,
        status: 'ready',
      },
      { transaction },
    );
    await DocumentProcessingJob.create(
      {
        documentId: row.id,
        jobType: 'text_extraction',
        status: pdf.status,
        attempts: 1,
        pageCount: pdf.pageCount,
        characterCount: pdf.characterCount,
        lastErrorCode: pdf.status === 'needs_review' ? 'NO_EXTRACTABLE_TEXT' : null,
      },
      { transaction },
    );
    return { document: row, key, pdf };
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
  const duplicate = await Document.findOne({
    where: {
      ownerUserId: ctx.userId,
      classification: 'individual_policy',
      sha256: prepared.sha256,
    },
    attributes: ['id'],
    transaction,
  });
  if (duplicate) {
    throw new AppError(409, 'DUPLICATE_POLICY_DOCUMENT', 'Este documento ya está asociado a una póliza de su cuenta', {
      documentId: duplicate.id,
    });
  }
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
  return { buffer, filename: row.originalFilename, mimeType: row.mimeType };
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
  return { buffer, filename: row.originalFilename, displayName: row.displayName ?? null, mimeType: row.mimeType };
}

/** Lectura local de texto de un PDF propio para validar citas manuales, sin enviar datos a IA. */
async function extractOwnDocumentPages(ctx, documentId) {
  const { buffer, mimeType } = await download(ctx, documentId);
  if (mimeType !== 'application/pdf') throw new AppError(400, 'PDF_REQUIRED', 'Se requiere un PDF');
  return storage.readPages(buffer);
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

const summarizeJob = (job) => ({
  status: job.status,
  attempts: job.attempts,
  attemptsExhausted: job.attempts >= MAX_ATTEMPTS,
  lastErrorCode: job.lastErrorCode,
  // Un «processing» sin actividad reciente es una ejecución interrumpida (ADR 0033).
  stale: job.status === 'processing' && Date.now() - new Date(job.updatedAt).getTime() >= STALE_PROCESSING_MS,
});

async function getReadingJob(ctx, documentId) {
  await assertOwnPolicyDocument(ctx, documentId);
  const job = await DocumentProcessingJob.findOne({ where: { documentId, jobType: 'policy_reading' } });
  return job ? summarizeJob(job) : null;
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
    // Un análisis confirmado solo se reprocesa a petición explícita (ADR 0033).
    if ((job.status === 'succeeded' || job.status === 'needs_review') && !reprocess) return { claimed: false };
    if (job.attempts >= MAX_ATTEMPTS)
      throw new AppError(409, 'PROCESSING_ATTEMPTS_EXCEEDED', 'Se alcanzó el máximo de intentos para este documento');
    // Un reanálisis fallido no debe perder lo que ya existía: pendiente de confirmar o confirmado.
    const hadReview = job.status === 'needs_review';
    const hadConfirmed = job.status === 'succeeded';
    await job.update({ status: 'processing', attempts: job.attempts + 1, lastErrorCode: null }, { transaction });
    return { claimed: true, hadReview, hadConfirmed };
  });
}

/** Bloquea el documento propio dentro de la transacción y devuelve su lectura. */
async function lockReadingJob(ctx, documentId, transaction) {
  await assertOwnPolicyDocument(ctx, documentId, { lock: transaction.LOCK.UPDATE, transaction });
  const job = await DocumentProcessingJob.findOne({ where: { documentId, jobType: 'policy_reading' }, transaction });
  return job ? summarizeJob(job) : null;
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
    attributes: [
      'id',
      'category',
      'originalFilename',
      'displayName',
      'mimeType',
      'sizeBytes',
      'sha256',
      'status',
      'createdAt',
    ],
    include: [
      { model: DocumentProcessingJob, as: 'processingJob', attributes: ['pageCount', 'status'], required: false },
    ],
  });
  if (rows.length !== new Set(ids).size) throw notFound();
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    filename: row.originalFilename,
    displayName: row.displayName ?? null,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    sha256: row.sha256,
    status: row.status,
    pageCount: row.mimeType === 'application/pdf' ? (row.processingJob?.pageCount ?? null) : 1,
    processingStatus: row.processingJob?.status ?? null,
    createdAt: row.createdAt,
  }));
}

/** Exportación de los PDF consolidados propios (RF-17): sin contenido, solo metadatos y composición. */
async function exportOwnConsolidations(ctx) {
  if (ctx.role !== 'insured') throw notFound();
  const rows = await DocumentConsolidation.findAll({ where: { userId: ctx.userId }, order: [['createdAt', 'ASC']] });
  return rows.map((row) => ({
    id: row.id,
    documentId: row.documentId,
    createdAt: row.createdAt,
    sha256: row.sha256,
    pageCount: row.pageCount,
    seriesId: row.seriesId,
    versionNumber: row.versionNumber,
    manifest: row.manifest,
  }));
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
      'displayName',
      'docCategory',
      'createdAt',
    ],
    order: [['createdAt', 'ASC']],
  });
  return rows.map((row) => ({
    id: row.id,
    classification: row.classification,
    displayName: row.displayName,
    docCategory: row.docCategory,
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

/** De los trabajos de lectura dados, los de documentos de póliza propios (para enlazar avisos). */
async function listOwnReadingJobDocuments(ctx, jobIds) {
  if (ctx.role !== 'insured') throw notFound();
  const rows = await DocumentProcessingJob.findAll({
    where: { id: jobIds, jobType: 'policy_reading' },
    attributes: ['id', 'documentId'],
    include: [
      {
        model: Document,
        as: 'document',
        attributes: [],
        where: { ownerUserId: ctx.userId, classification: 'individual_policy' },
        required: true,
      },
    ],
  });
  return rows.map((row) => ({ id: row.id, documentId: row.documentId }));
}

module.exports = {
  MAX_ATTEMPTS,
  listOwnReadingJobDocuments,
  listFinishedReadingJobs,
  claimReadingJob,
  extractOwnPolicyPages,
  exportOwn,
  exportOwnConsolidations,
  finishReadingJob,
  getOwnDocumentMetadata,
  getReadingJob,
  lockReadingJob,
  createPolicyDocument,
  createInstitutionalDocument,
  download,
  extractOwnDocumentPages,
  list,
  preparePdf,
  readOwnPolicyDocument,
  readInstitutionalDocument,
  createPrivateDocument,
  prepareClaimFiles,
  storeClaimFiles,
  createClaimDocuments,
  createGeneratedPdf,
  removePreparedFile: storage.remove,
  upload,
};

/** RF-17: borra las filas de documentos privados; los archivos se eliminan antes. */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    // Antes que documents: la clave foránea de la consolidación lo impediría.
    'DELETE FROM document_consolidations WHERE user_id = :userId',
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
