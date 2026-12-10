const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const service = require('./policy.service');
const contractDocuments = require('./contract-document.service');
const { contractDocument, parseVersion } = require('./policy.schema');
const { MAX_BYTES } = require('../document-management/document-storage.service');
const jobs = require('../insurance-intelligence/agent-events.service');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 16, parts: 18, fieldSize: 4096 },
});
const parseUpload = (req, res, next) =>
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return next(
      new AppError(
        tooLarge ? 413 : 400,
        tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        tooLarge ? 'El PDF supera el límite de 15 MB' : 'La carga del documento no es válida',
      ),
    );
  });
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};
const id = (value) => {
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return parsed.data;
};
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
router.get(
  '/',
  handle(async (req, res) => res.json({ policies: await service.list(req.accessContext) })),
);
router.post(
  '/',
  parseUpload,
  handle(async (req, res) => {
    const policy = await service.create(req.accessContext, req.body, req.file);
    // Tras confirmar la transacción; un fallo de IA nunca revierte ni retrasa el alta.
    await jobs.emitSafely(req.accessContext, 'policy_created', { policyId: policy.id, versionId: policy.versionId });
    res.status(201).json({ policy });
  }),
);
router.get(
  '/:policyId',
  handle(async (req, res) => res.json({ policy: await service.get(req.accessContext, id(req.params.policyId)) })),
);
router.get(
  '/:policyId/contract-documents',
  handle(async (req, res) => res.json({ documents: await contractDocuments.list(req.accessContext, id(req.params.policyId)) })),
);
router.post(
  '/:policyId/contract-documents',
  parseUpload,
  handle(async (req, res) => {
    const parsed = contractDocument.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_CONTRACT_DOCUMENT', 'Revise el tipo y las fechas del documento');
    const document = await contractDocuments.add(req.accessContext, id(req.params.policyId), parsed.data, req.file);
    return res.status(201).json({ document });
  }),
);
router.post(
  '/:policyId/versions',
  parseUpload,
  handle(async (req, res) => {
    const effectiveFrom = parseVersion(req.body);
    const policyId = id(req.params.policyId);
    const version = await service.addVersion(req.accessContext, policyId, effectiveFrom, req.file);
    await jobs.emitSafely(req.accessContext, 'policy_version_added', { policyId, versionId: version.id });
    res.status(201).json({ version });
  }),
);
router.post(
  '/:policyId/versions/:versionId/confirm',
  handle(async (req, res) => {
    const policyId = id(req.params.policyId);
    const version = await service.confirmVersion(req.accessContext, policyId, id(req.params.versionId));
    await jobs.emitSafely(req.accessContext, 'analysis_confirmed', { policyId, versionId: version.id });
    res.json({ version });
  }),
);
router.get(
  '/:policyId/versions/:versionId/content',
  handle(async (req, res) => {
    const { buffer, filename } = await service.readVersionDocument(
      req.accessContext,
      id(req.params.policyId),
      id(req.params.versionId),
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'no-store',
    });
    return res.send(buffer);
  }),
);

module.exports = router;
