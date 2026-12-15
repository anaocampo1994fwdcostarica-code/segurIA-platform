const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const schema = require('./claims.schema');
const service = require('./claims.service');
const jobs = require('../insurance-intelligence/agent-events.service');
const { MAX_BYTES } = require('../document-management/document-storage.service');

const router = express.Router();
const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 2, fields: 1, parts: 3, fieldSize: 12000 },
});
const multipartFiles = (req, res, next) =>
  fileUpload.array('files', 2)(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return next(
      new AppError(
        tooLarge ? 413 : 400,
        tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        tooLarge ? 'Cada archivo debe pesar hasta 15 MB' : 'La carga de archivos no es válida',
      ),
    );
  });
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req.accessContext, req, res);
  } catch (error) {
    return next(error);
  }
};
const id = (value) => {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return result.data;
};
const parse = (target, data) => {
  const result = schema.parse(target, data);
  if (!result) throw new AppError(400, 'INVALID_CLAIM_INPUT', 'Revise los datos ingresados');
  return result;
};
router.get(
  '/',
  handle(async (ctx, req, res) => res.json({ claims: await service.list(ctx, parse(schema.listFilter, req.query)) })),
);
router.post(
  '/',
  handle(async (ctx, req, res) => {
    const claim = await service.create(ctx, parse(schema.createClaim, req.body));
    await jobs.emitSafely(ctx, 'claim_created', { claimId: claim.id });
    return res.status(201).json({ claim });
  }),
);
router.get(
  '/summary',
  handle(async (ctx, req, res) => res.json({ summary: await service.summary(ctx) })),
);
router.get(
  '/:claimId/email-draft',
  handle(async (ctx, req, res) => res.json({ draft: await service.emailDraft(ctx, id(req.params.claimId)) })),
);
router.get(
  '/:claimId',
  handle(async (ctx, req, res) => res.json({ claim: await service.get(ctx, id(req.params.claimId)) })),
);
router.get(
  '/:claimId/expedient',
  handle(async (ctx, req, res) => res.json({ expedient: await service.listExpedient(ctx, id(req.params.claimId)) })),
);
router.post(
  '/:claimId/expedient/files',
  multipartFiles,
  handle(async (ctx, req, res) => {
    let typeIds;
    try {
      typeIds = JSON.parse(req.body.documentTypeIds ?? '');
    } catch {
      throw new AppError(400, 'INVALID_DOCUMENT_TYPES', 'Seleccione una categoría para cada archivo');
    }
    if (!Array.isArray(typeIds) || typeIds.some((item) => !z.string().uuid().safeParse(item).success))
      throw new AppError(400, 'INVALID_DOCUMENT_TYPES', 'Seleccione una categoría para cada archivo');
    const expedient = await service.uploadExpedientFiles(ctx, id(req.params.claimId), req.files, typeIds);
    return res.status(201).json({ expedient });
  }),
);
router.patch(
  '/:claimId/expedient/documents/:documentId',
  handle(async (ctx, req, res) => {
    const expedient = await service.updateExpedientDocument(
      ctx,
      id(req.params.claimId),
      id(req.params.documentId),
      parse(schema.expedientDocumentUpdate, req.body),
    );
    return res.json({ expedient });
  }),
);
router.delete(
  '/:claimId/expedient/documents/:documentId',
  handle(async (ctx, req, res) => {
    const expedient = await service.unlinkExpedientDocument(ctx, id(req.params.claimId), id(req.params.documentId));
    return res.json({ expedient });
  }),
);
router.patch(
  '/:claimId/expedient/order',
  handle(async (ctx, req, res) => {
    const { documentIds } = parse(schema.expedientDocumentOrder, req.body);
    return res.json({ expedient: await service.reorderExpedientDocuments(ctx, id(req.params.claimId), documentIds) });
  }),
);
router.post(
  '/:claimId/expedient/preview',
  handle(async (ctx, req, res) => {
    const manifest = parse(schema.expedientManifest, req.body);
    const result = await service.prepareExpedient(ctx, id(req.params.claimId), manifest);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="vista-previa-expediente.pdf"',
      'Content-Length': String(result.buffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'no-store',
    });
    return res.send(result.buffer);
  }),
);
router.post(
  '/:claimId/expedient/generate',
  handle(async (ctx, req, res) => {
    const input = parse(schema.generateExpedient, req.body);
    const expedient = await service.generateExpedient(ctx, id(req.params.claimId), input.generationKey, input.manifest);
    return res.status(201).json({ expedient });
  }),
);
router.patch(
  '/:claimId',
  handle(async (ctx, req, res) => {
    const claimId = id(req.params.claimId);
    const input = parse(schema.updateClaim, req.body);
    const before = input.status ? await service.get(ctx, claimId) : null;
    const claim = await service.update(ctx, claimId, input);
    // Solo un cambio de estado activa la IA; editar notas, montos o descripción no.
    if (before && before.status !== claim.status) await jobs.emitSafely(ctx, 'claim_status_changed', { claimId });
    return res.json({ claim });
  }),
);
router.patch(
  '/:claimId/requirements/:requirementId',
  handle(async (ctx, req, res) => {
    const { fulfilled } = parse(schema.requirement, req.body);
    const claimId = id(req.params.claimId);
    const requirementId = id(req.params.requirementId);
    const before = (await service.get(ctx, claimId)).requirements.find((item) => item.id === requirementId);
    const claim = await service.setRequirement(ctx, claimId, requirementId, fulfilled);
    // Alternar requisitos no reencola por cada clic: solo si no hay un análisis en curso o reciente.
    if (before && before.fulfilled !== fulfilled && !(await jobs.hasRecentClaimAnalysis(ctx, claimId, 60)))
      await jobs.emitSafely(ctx, 'claim_status_changed', { claimId });
    return res.json({ claim });
  }),
);
router.put(
  '/:claimId/requirements/:requirementId/documents/:documentId',
  handle(async (ctx, req, res) => {
    const claimId = id(req.params.claimId);
    const claim = await service.setRequirementEvidence(
      ctx,
      claimId,
      id(req.params.requirementId),
      id(req.params.documentId),
      parse(schema.requirementEvidence, req.body),
    );
    await jobs.emitSafely(ctx, 'claim_document_attached', { claimId });
    return res.json({ claim });
  }),
);
router.post(
  '/:claimId/documents',
  handle(async (ctx, req, res) => {
    const { documentId, documentTypeItemId } = parse(schema.attachDocument, req.body);
    const claimId = id(req.params.claimId);
    const claim = await service.attachDocument(ctx, claimId, documentId, documentTypeItemId);
    await jobs.emitSafely(ctx, 'claim_document_attached', { claimId });
    return res.json({ claim });
  }),
);
router.post(
  '/:claimId/receipts',
  handle(async (ctx, req, res) => {
    const input = parse(schema.addReceipt, req.body);
    return res.status(201).json({ claim: await service.addReceipt(ctx, id(req.params.claimId), input) });
  }),
);
module.exports = router;
