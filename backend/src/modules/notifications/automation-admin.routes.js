// RF-27 / HU-27: el administrador consulta las ejecuciones. Solo datos técnicos agregados.
const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const AppError = require('../../shared/errors/AppError');
const runs = require('./automation-runs.service');
const transactional = require('./transactional.service');

const query = z.strictObject({
  workflow: z.enum(runs.WORKFLOWS).optional(),
  status: z.enum(runs.STATUSES).optional(),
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
    const [page, emailDelivery] = await Promise.all([runs.list(filters.data), transactional.getDeliverySummary()]);
    return res.json({ ...page, emailDelivery });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
