// RF-25 / HU-25: consulta de la auditoría, exclusiva de platform_admin. Sin escritura por API.
const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const AppError = require('../../shared/errors/AppError');
const audit = require('./audit.service');

const query = z.strictObject({
  action: z.enum(audit.ACTIONS).optional(),
  outcome: z.enum(audit.OUTCOMES).optional(),
  actorId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

const router = express.Router();
router.use(requireAuth(), requireRole('platform_admin'));
router.get('/', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const filters = query.safeParse(req.query);
    if (!filters.success) throw new AppError(400, 'VALIDATION_ERROR', 'Filtros no válidos');
    return res.json(await audit.list(filters.data));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
