const express = require('express');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');
const { listRegistrationDocuments, register } = require('./registration.controller');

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
module.exports = { authRouter, legalDocumentsRouter, registrationLimiter };
