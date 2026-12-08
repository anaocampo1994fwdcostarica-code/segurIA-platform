const express = require('express');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const service = require('./dashboard.service');

const router = express.Router();
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
router.get('/', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json({ dashboard: await service.getInsuredDashboard(req.accessContext) });
  } catch (error) {
    return next(error);
  }
});
module.exports = router;
