// Biblioteca «Mis documentos»: documentos privados (personal_private) del titular, con nombre y
// categoría propios, consolidación en PDF y asociación a trámites. El servidor filtra SIEMPRE por
// titular y clasificación; los documentos de póliza (individual_policy) nunca aparecen aquí.
const { randomUUID } = require('node:crypto');
const { Op, UniqueConstraintError, ForeignKeyConstraintError } = require('sequelize');
const { sequelize, Document, DocumentConsolidation, DocumentProcessingJob } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const documents = require('./document.service');
const storage = require('./document-storage.service');
const claims = require('../claims-tracking/claims.service');
const expedientPdf = require('../claims-tracking/expedient-pdf.service');
const { sanitizeName } = require('./document-name.service');
const audit = require('../platform-administration/audit.service');
const { overlap } = require('./expedient-overlap');

const LIBRARY_LIMIT = 200;
const PERSONAL = 'personal_private';
const notFound = () => new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
const STATUS_LABELS = {
  draft: 'En preparación',
  ready_to_send: 'Listo para enviar',
  submitted: 'Enviado',
  in_review: 'En revisión',
  information_required: 'Documentos pendientes',
  approved: 'Aprobado',
  partially_approved: 'Aprobado',
  partially_paid: 'Pago parcial',
  paid: 'Pagado',
  rejected: 'Rechazado',
  closed: 'Cerrado',
};
const dateLabel = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short', timeZone: 'America/Costa_Rica' });
const derivedName = (createdAt) => `Documento ${dateLabel.format(new Date(createdAt))}`;
const ownWhere = (ctx, extra = {}) => ({ ...extra, ownerUserId: ctx.userId, classification: PERSONAL });
const escapeLike = (text) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

function requireInsured(ctx) {
  if (ctx?.role !== 'insured' || !ctx.userId) throw notFound();
}

// ---------------------------------------------------------------- lectura

async function claimsByDocument(ctx, documentIds) {
  const map = new Map(documentIds.map((id) => [id, []]));
  if (!documentIds.length) return map;
  const [rows] = await sequelize.query(
    `SELECT ctd.document_id, ct.id, ct.external_reference, ct.care_type, ct.title, ct.status
       FROM claim_tracking_documents ctd
       JOIN claim_trackings ct ON ct.id = ctd.claim_tracking_id
      WHERE ctd.document_id IN (:ids) AND ct.user_id = :userId
      ORDER BY ct.created_at DESC, ct.id`,
    { replacements: { ids: documentIds, userId: ctx.userId } },
  );
  for (const row of rows)
    map.get(row.document_id)?.push({
      id: row.id,
      reference: row.external_reference || null,
      careLabel: row.care_type ? (claims.CARE_LABELS[row.care_type] ?? row.title) : row.title,
      statusLabel: STATUS_LABELS[row.status] ?? row.status,
    });
  return map;
}

async function versionsByDocument(ctx, documentIds) {
  if (!documentIds.length) return new Map();
  const rows = await DocumentConsolidation.findAll({
    where: { userId: ctx.userId, documentId: documentIds },
    attributes: ['documentId', 'versionNumber'],
  });
  return new Map(rows.map((row) => [row.documentId, row.versionNumber]));
}

function toItem(row, claimList, versionNumber) {
  return {
    id: row.id,
    displayName: row.displayName ?? derivedName(row.createdAt),
    docCategory: row.docCategory ?? null,
    filename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    pageCount: row.mimeType === 'application/pdf' ? (row.processingJob?.pageCount ?? null) : 1,
    status: row.status,
    sha256: row.sha256,
    createdAt: row.createdAt,
    isConsolidated: row.docCategory === 'consolidado',
    versionNumber: versionNumber ?? null,
    claims: claimList ?? [],
  };
}

const withJob = [{ model: DocumentProcessingJob, as: 'processingJob', attributes: ['pageCount'], required: false }];

async function list(ctx, filter) {
  requireInsured(ctx);
  const where = ownWhere(ctx);
  if (filter.category) where.docCategory = filter.category;
  if (filter.q) where.displayName = { [Op.iLike]: `%${escapeLike(filter.q)}%` };
  if (filter.claimId)
    where.id = {
      [Op.in]: sequelize.literal(
        `(SELECT ctd.document_id FROM claim_tracking_documents ctd
            JOIN claim_trackings ct ON ct.id = ctd.claim_tracking_id
           WHERE ct.id = ${sequelize.escape(filter.claimId)} AND ct.user_id = ${sequelize.escape(ctx.userId)})`,
      ),
    };
  const [total, rows] = await Promise.all([
    Document.count({ where }),
    Document.findAll({
      where,
      include: withJob,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'ASC'],
      ],
      limit: filter.limit,
      offset: filter.offset,
    }),
  ]);
  const rowIds = rows.map((row) => row.id);
  const [claimMap, versions] = await Promise.all([claimsByDocument(ctx, rowIds), versionsByDocument(ctx, rowIds)]);
  return { documents: rows.map((row) => toItem(row, claimMap.get(row.id), versions.get(row.id))), total };
}

/** Total de «Mis documentos» del titular, sin filtros ni paginación. */
async function count(ctx) {
  requireInsured(ctx);
  return Document.count({ where: ownWhere(ctx) });
}

async function getItem(ctx, id, options = {}) {
  requireInsured(ctx);
  const row = await Document.findOne({ where: ownWhere(ctx, { id }), include: withJob, ...options });
  if (!row) throw notFound();
  const [claimMap, versions] = await Promise.all([claimsByDocument(ctx, [row.id]), versionsByDocument(ctx, [row.id])]);
  return toItem(row, claimMap.get(row.id), versions.get(row.id));
}

// ---------------------------------------------------------------- escritura

// Serializa las altas de una misma cuenta (tope de la biblioteca e idempotencia de consolidación).
const lockLibrary = (ctx, transaction) =>
  sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:key))', {
    replacements: { key: `document_library:${ctx.userId}` },
    transaction,
  });

async function assertRoom(ctx, transaction) {
  const count = await Document.count({ where: ownWhere(ctx), transaction });
  if (count >= LIBRARY_LIMIT)
    throw new AppError(409, 'LIBRARY_FULL', `La biblioteca admite hasta ${LIBRARY_LIMIT} documentos`);
}

async function upload(ctx, { file, displayName, docCategory }) {
  requireInsured(ctx);
  if (!file) throw new AppError(400, 'INVALID_DOCUMENT', 'Adjunte un archivo PDF, JPG o PNG');
  let name = null;
  if (displayName !== undefined) {
    name = sanitizeName(displayName);
    if (!name) throw new AppError(400, 'INVALID_DOCUMENT_INPUT', 'El nombre del documento no es válido');
  }
  const prepared = await documents.prepareClaimFiles([file]);
  await assertRoom(ctx);
  const duplicate = await Document.findOne({
    where: ownWhere(ctx, { sha256: prepared[0].sha256 }),
    attributes: ['id'],
    order: [['createdAt', 'ASC']],
  });
  const stored = await documents.storeClaimFiles(prepared);
  try {
    const id = await sequelize.transaction(async (transaction) => {
      await lockLibrary(ctx, transaction);
      await assertRoom(ctx, transaction);
      const [row] = await documents.createClaimDocuments(ctx, prepared, stored, transaction);
      await row.update({ displayName: name, docCategory: docCategory ?? null }, { transaction });
      return row.id;
    });
    return { document: await getItem(ctx, id), duplicateOf: duplicate?.id ?? null };
  } catch (error) {
    await Promise.all(stored.map(({ key }) => documents.removePreparedFile(key).catch(() => {})));
    throw error;
  }
}

async function update(ctx, id, changes) {
  requireInsured(ctx);
  const invalid = (message) => new AppError(400, 'INVALID_DOCUMENT_UPDATE', message);
  const values = {};
  if ('displayName' in changes) {
    if (changes.displayName === null) values.displayName = null;
    else {
      values.displayName = sanitizeName(changes.displayName);
      if (!values.displayName) throw invalid('El nombre del documento no es válido');
    }
  }
  if ('docCategory' in changes) values.docCategory = changes.docCategory;
  await sequelize.transaction(async (transaction) => {
    const row = await Document.findOne({
      where: ownWhere(ctx, { id }),
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!row) throw notFound();
    if ('docCategory' in values && row.docCategory === 'consolidado')
      throw invalid('La categoría de un documento consolidado no se puede cambiar');
    await row.update(values, { transaction });
  });
  return getItem(ctx, id);
}

async function remove(ctx, id) {
  requireInsured(ctx);
  const inUse = (claimList) =>
    new AppError(409, 'DOCUMENT_IN_USE', 'El documento está asociado a un trámite y no se puede eliminar', {
      claims: claimList,
    });
  let storageKey;
  try {
    await sequelize.transaction(async (transaction) => {
      const row = await Document.findOne({
        where: ownWhere(ctx, { id }),
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!row) throw notFound();
      const [used] = await sequelize.query(
        `SELECT ct.id, ct.external_reference
           FROM claim_trackings ct
          WHERE ct.user_id = :userId AND ct.id IN (
            SELECT claim_tracking_id FROM claim_tracking_documents WHERE document_id = :id
            UNION SELECT claim_tracking_id FROM claim_expedient_versions WHERE document_id = :id
            UNION SELECT claim_tracking_id FROM claim_requirement_evidence WHERE document_id = :id)
          ORDER BY ct.created_at DESC, ct.id`,
        { replacements: { id, userId: ctx.userId }, transaction },
      );
      if (used.length)
        throw inUse(used.map((claim) => ({ id: claim.id, reference: claim.external_reference || null })));
      await DocumentConsolidation.destroy({ where: { documentId: id, userId: ctx.userId }, transaction });
      await DocumentProcessingJob.destroy({ where: { documentId: id }, transaction });
      await row.destroy({ transaction });
      storageKey = row.storageKey;
    });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) throw inUse([]);
    throw error;
  }
  // El objeto se borra DESPUÉS de confirmar: un fallo aquí deja un huérfano, nunca un documento sin archivo.
  await storage.remove(storageKey).catch((error) => {
    // eslint-disable-next-line no-console
    console.error(`Biblioteca: no se pudo borrar un objeto almacenado (${error?.code ?? error?.name ?? 'Error'})`);
  });
  return { deleted: true };
}

// `expedient`: 'included' (entra en el PDF del reembolso), 'already_included' (todo estaba ya y no
// se repite) o 'partial_overlap' (entra, pero algunas páginas quedarán repetidas).
async function associate(ctx, id, { claimId, documentTypeItemId }) {
  requireInsured(ctx);
  // Valida propiedad y clasificación del documento ANTES de tocar el trámite.
  await documents.getOwnDocumentMetadata(ctx, [id]);
  let expedient = 'included';
  const includeInExpedient = async (includedIds, transaction) => {
    const rows = await DocumentConsolidation.findAll({
      where: { userId: ctx.userId },
      attributes: ['documentId', 'manifest'],
      transaction,
    });
    const found = overlap(id, includedIds, new Map(rows.map((row) => [row.documentId, row.manifest])));
    if (found === 'all') expedient = 'already_included';
    else if (found === 'partial') expedient = 'partial_overlap';
    return found !== 'all';
  };
  try {
    await claims.attachDocument(ctx, claimId, id, documentTypeItemId, { includeInExpedient });
  } catch (error) {
    // El documento se borró justo entre la comprobación y el vínculo: es 404, no un fallo interno.
    if (error instanceof ForeignKeyConstraintError) throw notFound();
    throw error;
  }
  return { document: await getItem(ctx, id), expedient };
}

// ---------------------------------------------------------------- consolidación

const MAX_CONCURRENT_COMPOSITIONS = 2;
let activeCompositions = 0;
const waiting = [];
async function withCompositionSlot(task) {
  if (activeCompositions >= MAX_CONCURRENT_COMPOSITIONS) await new Promise((resolve) => waiting.push(resolve));
  else activeCompositions += 1;
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else activeCompositions -= 1;
  }
}

async function findConsolidation(ctx, generationKey, options = {}) {
  return DocumentConsolidation.findOne({ where: { userId: ctx.userId, generationKey }, ...options });
}

async function findReplaced(ctx, documentId) {
  const row = await DocumentConsolidation.findOne({ where: { userId: ctx.userId, documentId } });
  if (!row) throw notFound();
  return row;
}

async function consolidate(ctx, { generationKey, name, manifest, replacesDocumentId }) {
  requireInsured(ctx);
  const title = name === undefined ? null : sanitizeName(name);
  if (name !== undefined && !title)
    throw new AppError(400, 'INVALID_EXPEDIENT_MANIFEST', 'El nombre del documento consolidado no es válido');
  const repeated = await findConsolidation(ctx, generationKey);
  if (repeated) return { document: await getItem(ctx, repeated.documentId), created: false };

  const ids = manifest.documents.map((entry) => entry.documentId);
  if (new Set(ids).size !== ids.length)
    throw new AppError(400, 'INVALID_EXPEDIENT_MANIFEST', 'La lista contiene documentos repetidos');
  await assertRoom(ctx);
  // Antes de componer: una versión anterior ajena o inexistente es 404.
  const replaced = replacesDocumentId ? await findReplaced(ctx, replacesDocumentId) : null;
  // Fuente de verdad: metadatos propios (personal_private); uno ajeno o de póliza da 404.
  const metadata = await documents.getOwnDocumentMetadata(ctx, ids);
  const normalized = claims.normalizeManifest(manifest, new Map(metadata.map((row) => [row.id, row])));
  const sources = new Map(metadata.map((row) => [row.id, { documentId: row.id, mimeType: row.mimeType }]));
  // Fuera de la transacción: componer es costoso y no debe retener una conexión.
  const composed = await withCompositionSlot(() =>
    expedientPdf.compose(ctx, sources, normalized, { title: 'Documentos SegurIA' }),
  );

  let storedKey = null;
  let outcome;
  try {
    outcome = await sequelize.transaction(async (transaction) => {
      await lockLibrary(ctx, transaction);
      const duplicate = await findConsolidation(ctx, generationKey, { transaction });
      if (duplicate) return { id: duplicate.documentId, created: false };
      await assertRoom(ctx, transaction);
      const generated = await documents.createGeneratedPdf(
        ctx,
        { buffer: composed.buffer, size: composed.buffer.length, mimetype: 'application/pdf' },
        transaction,
      );
      storedKey = generated.key;
      const today = new Date().toISOString().slice(0, 10);
      await generated.document.update(
        {
          displayName: title ?? `Consolidado ${today}`,
          docCategory: 'consolidado',
          originalFilename: `consolidado-${today}.pdf`,
        },
        { transaction },
      );
      // El bloqueo de la biblioteca serializa la numeración de versiones.
      const seriesId = replaced?.seriesId ?? randomUUID();
      const last = replaced
        ? await DocumentConsolidation.max('versionNumber', { where: { userId: ctx.userId, seriesId }, transaction })
        : 0;
      await DocumentConsolidation.create(
        {
          id: randomUUID(),
          userId: ctx.userId,
          documentId: generated.document.id,
          generationKey,
          manifest: normalized,
          pageCount: composed.pageCount,
          sha256: generated.document.sha256,
          seriesId,
          versionNumber: (last || 0) + 1,
        },
        { transaction },
      );
      await audit.record(
        { action: 'document.consolidated', resourceType: 'document', resourceId: generated.document.id },
        { transaction },
      );
      return { id: generated.document.id, created: true };
    });
  } catch (error) {
    if (storedKey) await storage.remove(storedKey).catch(() => {});
    if (error instanceof UniqueConstraintError) {
      const winner = await findConsolidation(ctx, generationKey);
      if (winner) return { document: await getItem(ctx, winner.documentId), created: false };
    }
    throw error;
  }
  return { document: await getItem(ctx, outcome.id), created: outcome.created };
}

module.exports = { LIBRARY_LIMIT, associate, consolidate, count, getItem, list, remove, update, upload };
