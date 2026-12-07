const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const service = require('./policy.service');
const { parseVersion } = require('./policy.schema');
const { MAX_BYTES } = require('../document-management/document-storage.service');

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
  handle(async (req, res) =>
    res.status(201).json({ policy: await service.create(req.accessContext, req.body, req.file) }),
  ),
);
router.get(
  '/:policyId',
  handle(async (req, res) => res.json({ policy: await service.get(req.accessContext, id(req.params.policyId)) })),
);
router.post(
  '/:policyId/versions',
  parseUpload,
  handle(async (req, res) => {
    const effectiveFrom = parseVersion(req.body);
    res
      .status(201)
      .json({ version: await service.addVersion(req.accessContext, id(req.params.policyId), effectiveFrom, req.file) });
  }),
);
router.post(
  '/:policyId/versions/:versionId/confirm',
  handle(async (req, res) => {
    res.json({
      version: await service.confirmVersion(req.accessContext, id(req.params.policyId), id(req.params.versionId)),
    });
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
