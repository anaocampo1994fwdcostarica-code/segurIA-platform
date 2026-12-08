// Endpoints que solo dispara n8n. Sin secreto configurado no existen (404).
const express = require('express');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');
const { verify } = require('./automation-signature');
const service = require('./transactional.service');
const runs = require('./automation-runs.service');

const WORKFLOWS = Object.freeze({
  'policy-processing': 'dispatchProcessing',
  'claim-deadlines': 'dispatchClaimDeadlines',
  'policy-renewals': 'dispatchRenewals',
});

const router = express.Router();
router.use((req, res, next) => {
  if (!env.AUTOMATION_HMAC_SECRET) return next('router');
  res.set('Cache-Control', 'no-store');
  return next();
});

for (const [name, method] of Object.entries(WORKFLOWS)) {
  router.post(`/notifications/${name}`, async (req, res, next) => {
    try {
      const authentic = verify({
        secret: env.AUTOMATION_HMAC_SECRET,
        timestamp: req.get('X-SegurIA-Timestamp'),
        signature: req.get('X-SegurIA-Signature'),
        path: req.originalUrl.split('?')[0],
      });
      if (!authentic) throw new AppError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      if (Number(req.get('content-length') ?? 0) > 0 || req.get('transfer-encoding'))
        throw new AppError(400, 'BODY_NOT_ALLOWED', 'Esta operación no admite cuerpo');
      // Solo las solicitudes auténticas dejan rastro: así no se puede llenar la bitácora.
      const meta = {
        workflow: name,
        signature: req.get('X-SegurIA-Signature'),
        correlationId: req.get('X-SegurIA-Execution-Id'),
      };
      return res.json(await runs.execute(meta, () => service[method]()));
    } catch (error) {
      return next(error);
    }
  });
}

module.exports = router;
