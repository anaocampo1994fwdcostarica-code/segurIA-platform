// /api/account: perfil propio (RF-15). El titular sale SIEMPRE de la sesión, nunca de la petición.
// Bearer sin cookies: no aplica CSRF.
const express = require('express');
const requireAuth = require('../../middlewares/require-auth');
const schema = require('./privacy.schema');
const service = require('./profile.service');

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};

const router = express.Router();
router.use(requireAuth());
router.get(
  '/profile',
  handle(async (req, res) => res.json({ profile: await service.getProfile(req.auth.userId) })),
);
router.patch(
  '/profile',
  handle(async (req, res) =>
    res.json({ profile: await service.updateProfile(req.auth.userId, schema.parseRectification(req.body)) }),
  ),
);

module.exports = router;
