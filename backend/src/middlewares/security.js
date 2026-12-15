const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const security = require('../config/security');
const AppError = require('../shared/errors/AppError');

function createSecurityMiddleware() {
  const allowedOrigins = new Set(security.CORS_ALLOWED_ORIGINS);
  const corsMiddleware = cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      // 403 explícito (no 500): un origen ajeno es un error del cliente, no del servidor.
      return callback(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origen de la solicitud no permitido'));
    },
    // Verbos que usan las rutas (router.put/patch/delete); sin ellos un navegador rechazaría el
    // preflight de un cliente de otro origen. Un origen ajeno sigue recibiendo 403.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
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
