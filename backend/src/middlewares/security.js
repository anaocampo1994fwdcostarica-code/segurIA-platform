const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const security = require('../config/security');

function createSecurityMiddleware() {
  const allowedOrigins = new Set(security.CORS_ALLOWED_ORIGINS);
  const corsMiddleware = cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Origen CORS no permitido'));
    },
    methods: ['GET', 'HEAD', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
    credentials: false,
    optionsSuccessStatus: 204,
  });

  const limiter = rateLimit({
    windowMs: security.RATE_LIMIT_WINDOW_MS,
    limit: security.RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => req.path === '/api/health' || req.path === '/api/ready',
    handler: (req, res) => res.status(429).json({ error: 'RATE_LIMITED', message: 'Demasiadas solicitudes' }),
  });

  return { helmetMiddleware: helmet(), corsMiddleware, limiter };
}

module.exports = { createSecurityMiddleware };
