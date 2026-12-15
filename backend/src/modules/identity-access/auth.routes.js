// Rutas de sesión bajo /api/auth (tarea 1.5 bloque B).
//
// Limitadores en memoria (express-rate-limit, MemoryStore): válidos para UNA instancia del
// proceso. Se reinician al reiniciar el servidor y no se comparten entre instancias; un
// despliegue con varias réplicas requerirá un almacén compartido (registro de riesgos R53).
// Ningún limitador bloquea cuentas de forma permanente: las ventanas expiran solas.
const crypto = require('node:crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const { MemoryStore, ipKeyGenerator, rateLimit } = require('express-rate-limit');
const requireAuth = require('../../middlewares/require-auth');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const controller = require('./auth.controller');
const cookies = require('./auth-cookies');
const auth = require('./auth.service');

const WINDOW_MS = 15 * 60 * 1000;
const stores = [];

function limiter({ limit, code, keyGenerator = (req) => ipKeyGenerator(req.ip), ...options }) {
  const store = new MemoryStore();
  stores.push(store);
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    store,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator,
    handler: (req, res) => res.status(429).json({ error: code, message: 'Demasiadas solicitudes' }),
    ...options,
  });
}

// La clave por cuenta es un HMAC del correo normalizado con una clave aleatoria del proceso:
// el correo nunca aparece en memoria del limitador ni es reversible desde la clave.
const accountKeySecret = crypto.randomBytes(32);
const accountKey = (req) =>
  crypto.createHmac('sha256', accountKeySecret).update(String(req.body.email).trim().toLowerCase()).digest('hex');

// Inicio de sesión, tres barreras por ventana de 15 minutos (iguales en todos los entornos):
//   1. 30 solicitudes por IP, correctas o no: tope total de abuso y de coste de bcrypt.
//   2. 10 intentos FALLIDOS por IP: fuerza bruta y rociado de contraseñas.
//   3. 5 intentos FALLIDOS por cuenta, venga de la IP que venga.
const loginIpTotalLimiter = limiter({ limit: 30, code: 'LOGIN_RATE_LIMITED' });
const loginIpFailureLimiter = limiter({ limit: 10, code: 'LOGIN_RATE_LIMITED', skipSuccessfulRequests: true });
// 5 intentos FALLIDOS por cuenta: los inicios de sesión correctos no cuentan.
const loginAccountLimiter = limiter({
  limit: 5,
  code: 'LOGIN_RATE_LIMITED',
  keyGenerator: accountKey,
  skip: (req) => typeof req.body?.email !== 'string',
  skipSuccessfulRequests: true,
});

// Refresh, CSRF y logout (R117, R131): detrás de un proxy todas las personas comparten IP, así que el
// cupo es de la sesión de la cookie (estable aunque el token rote). Sin sesión reconocible se cuenta
// por IP, y un techo por IP acota el abuso y las consultas a la base.
async function sessionKey(req) {
  const found = await auth.findCookieSession(cookies.readRefreshToken(req));
  return found ? `session:${found.session.id}` : `ip:${ipKeyGenerator(req.ip)}`;
}
const sessionIpCeiling = limiter({ limit: 600, code: 'SESSION_IP_RATE_LIMITED' });
const sessionLimiters = (code) => [sessionIpCeiling, limiter({ limit: 30, code, keyGenerator: sessionKey })];

const sameOriginOptional = requireTrustedOrigin({ requireOrigin: false });
const sameOriginRequired = requireTrustedOrigin({ requireOrigin: true });

const router = express.Router();
router.use(cookieParser());

router.post(
  '/login',
  sameOriginOptional,
  loginIpTotalLimiter,
  loginIpFailureLimiter,
  loginAccountLimiter,
  controller.login,
);
router.post('/refresh', sameOriginRequired, sessionLimiters('REFRESH_RATE_LIMITED'), controller.refresh);
router.post('/logout', sameOriginRequired, sessionLimiters('LOGOUT_RATE_LIMITED'), controller.logout);
router.get('/csrf', sessionLimiters('CSRF_RATE_LIMITED'), controller.csrf);
router.get('/me', requireAuth(), controller.me);
// RF-17: cualquier rol, solo sobre su propia cuenta. Cinco intentos fallidos por usuario.
router.post(
  '/account/delete',
  sameOriginRequired,
  requireAuth(),
  limiter({
    limit: 5,
    code: 'ACCOUNT_DELETION_RATE_LIMITED',
    keyGenerator: (req) => req.auth.userId,
    skipSuccessfulRequests: true,
  }),
  controller.deleteAccount,
);
router.post(
  '/forgot-password',
  sameOriginOptional,
  limiter({ limit: 3, code: 'FORGOT_PASSWORD_RATE_LIMITED' }),
  controller.forgotPassword,
);
router.post(
  '/reset-password',
  sameOriginOptional,
  limiter({ limit: 10, code: 'RESET_PASSWORD_RATE_LIMITED' }),
  controller.resetPassword,
);

// Solo para pruebas: reinicia los contadores en memoria entre casos.
async function resetAuthRateLimits() {
  await Promise.all(stores.map((store) => store.resetAll()));
}

module.exports = { resetAuthRateLimits, sessionRouter: router };
