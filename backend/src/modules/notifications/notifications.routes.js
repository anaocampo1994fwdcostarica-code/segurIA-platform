const express = require('express');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const { NOTIFICATION_TYPES } = require('./notifications.service');
const service = require('./transactional.service');

const preference = z.object({ type: z.enum(Object.keys(NOTIFICATION_TYPES)), emailEnabled: z.boolean() }).strict();
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};

const router = express.Router();
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
router.get(
  '/',
  handle(async (req, res) => res.json({ notifications: await service.list(req.accessContext) })),
);
router.get(
  '/preferences',
  handle(async (req, res) => res.json({ preferences: await service.getPreferences(req.accessContext) })),
);
router.post(
  '/preferences',
  handle(async (req, res) => {
    const input = preference.safeParse(req.body);
    if (!input.success) throw new AppError(400, 'INVALID_PREFERENCE', 'Revise la preferencia indicada');
    return res.json({ preferences: await service.setPreference(req.accessContext, input.data) });
  }),
);
router.post(
  '/read-all',
  handle(async (req, res) => res.json(await service.markAllRead(req.accessContext))),
);
router.post(
  '/:notificationId/read',
  handle(async (req, res) => {
    if (!z.uuid().safeParse(req.params.notificationId).success)
      throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
    return res.json({ notification: await service.markRead(req.accessContext, req.params.notificationId) });
  }),
);

module.exports = router;
