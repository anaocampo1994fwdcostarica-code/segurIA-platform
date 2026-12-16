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
const { isOpaqueToken } = require('./opaque-token');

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

// Refresh, CSRF y logout (R117, R131, R141). Detrás de un proxy todas las personas comparten IP (TRUST_PROXY=false),
// así que un cupo por IP se agota entre todos los visitantes y deja a una persona con sesión válida sin poder
// renovarla. Por eso:
//   1. SIN cookie de formato válido no se limita nunca: no hay sesión que consultar, la solicitud no toca la
//      base y siempre termina en 401 (o 204 en logout). El primer acceso debe llegar al inicio de sesión.
//   2. Con una sesión reconocible el cupo es de esa sesión (estable aunque el token rote).
//   3. Con una cookie que no corresponde a ninguna sesión (vieja o inventada) el cupo es de la IP: son las únicas
//      que cuestan una consulta a la base sin una clave propia.
//   4. Un techo por IP acota, solo a quien trae cookie, la suma de todo lo anterior.
// Los cupos se miden en recargas: una recarga completa son 2 solicitudes (csrf + refresh).
const SESSION_LIMITS = Object.freeze({ session: 120, unrecognizedCookie: 120, ceiling: 3000 });

const hasCookie = (req) => isOpaqueToken(cookies.readRefreshToken(req));
// Una sola búsqueda de sesión por solicitud, compartida por los limitadores.
const lookups = new WeakMap();
function lookupSession(req) {
  if (!lookups.has(req)) lookups.set(req, auth.findCookieSession(cookies.readRefreshToken(req)));
  return lookups.get(req);
}
const sessionKey = async (req) => `session:${(await lookupSession(req)).session.id}`;
const noSession = async (req) => !hasCookie(req) || !(await lookupSession(req));
const knownSession = async (req) => !hasCookie(req) || Boolean(await lookupSession(req));

// Los cupos son parámetros para que las pruebas usen valores pequeños en lugar de miles de solicitudes.
function buildSessionLimiters({ session, unrecognizedCookie, ceiling } = SESSION_LIMITS) {
  const cookieCeiling = limiter({
    limit: ceiling,
    code: 'SESSION_IP_RATE_LIMITED',
    skip: (req) => !hasCookie(req),
  });
  return (code) => [
    cookieCeiling,
    limiter({ limit: session, code, keyGenerator: sessionKey, skip: noSession }),
    limiter({ limit: unrecognizedCookie, code, skip: knownSession }),
  ];
}
const sessionLimiters = buildSessionLimiters();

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

module.exports = { SESSION_LIMITS, buildSessionLimiters, resetAuthRateLimits, sessionRouter: router };
