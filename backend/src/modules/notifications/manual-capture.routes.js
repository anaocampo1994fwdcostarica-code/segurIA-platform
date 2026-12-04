const express = require('express');
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');
const { isManualCaptureRuntimeAuthorized } = require('../../config/manual-runtime-context');
const capture = require('./manual-capture.service');

const router = express.Router();

function noStore(req, res, next) {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  });
  next();
}

function rejectCrossOrigin(req, res, next) {
  if (req.headers.origin) return res.status(403).json({ error: 'MANUAL_CAPTURE_FORBIDDEN' });
  next();
}

function requireLocalOperator(req, res, next) {
  const remoteAddress = req.socket.remoteAddress;
  if (remoteAddress !== '127.0.0.1') return res.status(403).json({ error: 'MANUAL_CAPTURE_FORBIDDEN' });

  const authorization = req.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match || !capture.credentialsEqual(match[1], env.MANUAL_CAPTURE_OPERATOR_KEY)) {
    return res.status(401).json({ error: 'MANUAL_CAPTURE_UNAUTHORIZED' });
  }
  next();
}

const operatorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.socket.remoteAddress ?? 'unknown',
  handler: (req, res) => res.status(429).json({ error: 'MANUAL_CAPTURE_RATE_LIMITED' }),
});

router.use(noStore);
router.use(rejectCrossOrigin);
router.use((req, res, next) => {
  if (!isManualCaptureRuntimeAuthorized() || !capture.isEnabled()) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  next();
});
router.use(requireLocalOperator);
router.use(operatorLimiter);
router.use(express.json({ limit: '2kb', type: 'application/json' }));

router.post('/verification', async (req, res) => {
  const recipient = capture.normalizeRecipient(req.body?.recipient);
  const result = await capture.consumeVerification(recipient);
  if (!result) return res.status(404).json({ error: 'MANUAL_CAPTURE_NOT_AVAILABLE' });
  return res.status(200).json(result);
});

// Enlace de recuperación de contraseña: ruta y almacén separados de la verificación.
router.post('/password-reset', async (req, res) => {
  const recipient = capture.normalizeRecipient(req.body?.recipient);
  const result = await capture.consumePasswordReset(recipient);
  if (!result) return res.status(404).json({ error: 'MANUAL_CAPTURE_NOT_AVAILABLE' });
  return res.status(200).json(result);
});

module.exports = router;
