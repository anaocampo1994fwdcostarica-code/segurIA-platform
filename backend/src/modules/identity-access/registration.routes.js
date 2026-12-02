const express = require('express');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');
const { listRegistrationDocuments, register } = require('./registration.controller');
const { resend, verify } = require('./email-verification.controller');

const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) =>
    res.status(429).json({ error: 'REGISTRATION_RATE_LIMITED', message: 'Demasiadas solicitudes de registro' }),
});
const legalDocumentsRouter = express.Router();
legalDocumentsRouter.get('/registration', listRegistrationDocuments);
const authRouter = express.Router();
authRouter.post('/register', registrationLimiter, register);
authRouter.post(
  '/verify-email',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'VERIFICATION_RATE_LIMITED', message: 'Demasiados intentos' }),
  }),
  verify,
);
authRouter.post(
  '/resend-verification',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'RESEND_RATE_LIMITED', message: 'Demasiadas solicitudes' }),
  }),
  resend,
);
module.exports = { authRouter, legalDocumentsRouter, registrationLimiter };
