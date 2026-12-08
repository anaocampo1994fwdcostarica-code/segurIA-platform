// RF-26 / HU-26: estado de las integraciones, exclusivo de platform_admin. Solo lectura.
const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const AppError = require('../../shared/errors/AppError');
const integrations = require('./integration-log.service');

const query = z.strictObject({
  service: z.enum(integrations.SERVICES).optional(),
  outcome: z.enum(integrations.OUTCOMES).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};

const router = express.Router();
router.use(requireAuth(), requireRole('platform_admin'));
router.get(
  '/',
  handle(async (req, res) => res.json({ integrations: await integrations.getStatus() })),
);
router.get(
  '/events',
  handle(async (req, res) => {
    const filters = query.safeParse(req.query);
    if (!filters.success) throw new AppError(400, 'VALIDATION_ERROR', 'Filtros no válidos');
    return res.json(await integrations.list(filters.data));
  }),
);

module.exports = router;
