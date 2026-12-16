// Límite por titular para toda operación que puede consumir el proveedor (compartido por /api/ai
// y los endpoints de negocio que encolan o ejecutan agentes).
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');
const { triage } = require('./assistance-triage');

const options = {
  windowMs: 60_000,
  limit: env.AI_RATE_LIMIT_PER_MINUTE,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas de IA' }),
};

const consumption = rateLimit(options);

// Solo para los mensajes del chat: una emergencia nunca espera al límite de IA (ADR 0041). Se responde
// sin modelo, así que no consume proveedor. No se aplica a otras rutas: allí un campo `message` no
// debe poder esquivar el límite.
const consumptionChat = rateLimit({
  ...options,
  skip: (req) => typeof req.body?.message === 'string' && triage(req.body.message) !== null,
});

module.exports = { consumption, consumptionChat };
