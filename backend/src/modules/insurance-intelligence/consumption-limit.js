// Límite por titular para toda operación que puede consumir el proveedor (compartido por /api/ai
// y los endpoints de negocio que encolan o ejecutan agentes).
const { rateLimit } = require('express-rate-limit');
const env = require('../../config/env');

const consumption = rateLimit({
  windowMs: 60_000,
  limit: env.AI_RATE_LIMIT_PER_MINUTE,
  keyGenerator: (req) => req.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas consultas de IA' }),
});

module.exports = { consumption };
