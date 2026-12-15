const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireActiveOrganization, requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const service = require('./policy.service');
const { parseEffectiveFrom } = require('./product.schema');
const { MAX_BYTES } = require('../document-management/document-storage.service');

const catalogRouter = express.Router();
const organizationRouter = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 2, parts: 4, fieldSize: 128 },
});
const multipart = (req, res, next) =>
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

catalogRouter.use(requireAuth(), requireRole('insured', 'insurer_manager'), attachAccessContext());
catalogRouter.get(
  '/',
  handle(async (req, res) => res.json({ products: await service.listProducts(req.accessContext) })),
);
catalogRouter.get(
  '/:productId/terms/:versionId/content',
  handle(async (req, res) => {
    const { buffer, filename } = await service.readProductTerms(
      req.accessContext,
      id(req.params.productId),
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

organizationRouter.use(
  requireAuth(),
  requireRole('insurer_manager'),
  requireActiveOrganization(),
  attachAccessContext(),
);
organizationRouter.get(
  '/',
  handle(async (req, res) => res.json({ products: await service.listProducts(req.accessContext) })),
);
organizationRouter.post(
  '/',
  handle(async (req, res) =>
    res.status(201).json({ product: await service.createProduct(req.accessContext, req.body) }),
  ),
);
organizationRouter.patch(
  '/:productId',
  handle(async (req, res) =>
    res.json({ product: await service.updateProduct(req.accessContext, id(req.params.productId), req.body) }),
  ),
);
organizationRouter.post(
  '/:productId/terms',
  multipart,
  handle(async (req, res) => {
    const effectiveFrom = parseEffectiveFrom(req.body?.effectiveFrom);
    res.status(201).json({
      version: await service.addProductTerms(req.accessContext, id(req.params.productId), effectiveFrom, req.file),
    });
  }),
);
organizationRouter.post(
  '/:productId/terms/:versionId/publish',
  handle(async (req, res) => {
    res.json({
      version: await service.publishProductTerms(req.accessContext, id(req.params.productId), id(req.params.versionId)),
    });
  }),
);

module.exports = { catalogRouter, organizationRouter };
