const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const service = require('./document.service');
const { contentDisposition } = require('./document-name.service');
const { MAX_BYTES } = require('./document-storage.service');

const router = express.Router();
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
const uuid = (value) => {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  return result.data;
};
router.use(requireAuth(), requireRole('insured', 'insurer_manager'), attachAccessContext());
router.get(
  '/',
  handle(async (req, res) => res.json({ documents: await service.list(req.accessContext) })),
);
router.post(
  '/',
  multipart,
  handle(async (req, res) =>
    res
      .status(201)
      .json({ document: await service.upload(req.accessContext, { category: req.body.category, file: req.file }) }),
  ),
);
router.get(
  '/:documentId/content',
  handle(async (req, res) => {
    const downloaded = await service.download(req.accessContext, uuid(req.params.documentId));
    res.set({
      'Content-Type': downloaded.mimeType || 'application/pdf',
      'Content-Disposition': contentDisposition(
        downloaded.displayName ?? downloaded.filename.replace(/\.[^.]*$/, ''),
        downloaded.mimeType,
      ),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'no-store',
    });
    return res.send(downloaded.buffer);
  }),
);
module.exports = router;
