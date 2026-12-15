const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const { MemoryStore, rateLimit } = require('express-rate-limit');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const { MAX_BYTES } = require('../document-management/document-storage.service');
const schema = require('./library.schema');
const service = require('../document-management/document-library.service');

const router = express.Router();
const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 2, parts: 3, fieldSize: 1024 },
});
const multipart = (req, res, next) =>
  fileUpload.single('file')(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return next(
      new AppError(
        tooLarge ? 413 : 400,
        tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        tooLarge ? 'El archivo supera el límite de 15 MB' : 'La carga del documento no es válida',
      ),
    );
  });
// Límites por persona usuaria (no por IP): se aplican tras autenticar.
const stores = [];
const perUser = (limit) => {
  const store = new MemoryStore();
  stores.push(store);
  return rateLimit({
    store,
    windowMs: 10 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.accessContext.userId,
    handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas solicitudes' }),
  });
};
const uploadLimiter = perUser(30);
const consolidateLimiter = perUser(10);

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
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  return result.data;
};
const parse = (target, data, code, message = 'Revise los datos ingresados') => {
  const result = schema.parse(target, data);
  if (!result) throw new AppError(400, code, message);
  return result;
};

router.use(requireAuth(), requireRole('insured'), attachAccessContext());

router.get(
  '/',
  handle(async (ctx, req, res) =>
    res.json(await service.list(ctx, parse(schema.listFilter, req.query, 'INVALID_FILTER', 'Filtro no válido'))),
  ),
);
router.post(
  '/',
  uploadLimiter,
  multipart,
  handle(async (ctx, req, res) => {
    const fields = parse(schema.uploadFields, { ...req.body }, 'INVALID_DOCUMENT_INPUT');
    const result = await service.upload(ctx, { file: req.file, ...fields });
    return res.status(201).json(result);
  }),
);
router.post(
  '/consolidate',
  consolidateLimiter,
  handle(async (ctx, req, res) => {
    const input = parse(schema.consolidate, req.body, 'INVALID_EXPEDIENT_MANIFEST');
    const { document, created } = await service.consolidate(ctx, input);
    return res.status(created ? 201 : 200).json({ document });
  }),
);
router.get(
  '/:documentId',
  handle(async (ctx, req, res) => res.json({ document: await service.getItem(ctx, id(req.params.documentId)) })),
);
router.patch(
  '/:documentId',
  handle(async (ctx, req, res) => {
    const documentId = id(req.params.documentId);
    const changes = parse(schema.updateDocument, req.body, 'INVALID_DOCUMENT_UPDATE');
    return res.json({ document: await service.update(ctx, documentId, changes) });
  }),
);
router.delete(
  '/:documentId',
  handle(async (ctx, req, res) => res.json(await service.remove(ctx, id(req.params.documentId)))),
);
router.post(
  '/:documentId/associate',
  handle(async (ctx, req, res) => {
    const documentId = id(req.params.documentId);
    const input = parse(schema.associate, req.body, 'INVALID_DOCUMENT_INPUT');
    return res.json(await service.associate(ctx, documentId, input));
  }),
);

// Solo para pruebas: reinicia los contadores por persona usuaria.
router.resetRateLimits = () => stores.forEach((store) => store.resetAll());

module.exports = router;
