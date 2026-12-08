// Cookies de sesión y protección CSRF (ADR 0010, tarea 1.5 bloque B).
// - Refresh: HttpOnly, SameSite=Strict, Path=/api/auth, sin Domain; prefijo __Secure- y
//   Secure cuando COOKIE_SECURE=true (obligatorio en producción).
// - CSRF: doble envío firmado (csrf-csrf). El identificador de sesión que entra en el HMAC
//   es el id de auth_sessions RESUELTO POR EL SERVIDOR (req.csrfSessionId), nunca un valor
//   del cliente. Como no cambia al rotar el refresh token, todas las pestañas de la misma
//   sesión comparten un token CSRF válido y pedir uno nuevo no invalida el de otra pestaña.
const { doubleCsrf } = require('csrf-csrf');
const env = require('../../config/env');

const COOKIE_PATH = '/api/auth';
const prefix = env.COOKIE_SECURE ? '__Secure-' : '';
const REFRESH_COOKIE = `${prefix}seguria_rt`;
const CSRF_COOKIE = `${prefix}seguria_csrf`;
const CSRF_HEADER = 'x-csrf-token';

const baseCookieOptions = Object.freeze({
  httpOnly: true,
  sameSite: 'strict',
  secure: env.COOKIE_SECURE,
  path: COOKIE_PATH,
});

const { generateCsrfToken, validateRequest } = doubleCsrf({
  getSecret: () => env.CSRF_SECRET,
  // Sin sesión resuelta por el servidor no existe identificador: la validación falla.
  getSessionIdentifier: (req) => {
    if (typeof req.csrfSessionId !== 'string' || req.csrfSessionId === '') {
      throw new Error('CSRF sin sesión resuelta por el servidor');
    }
    return req.csrfSessionId;
  },
  cookieName: CSRF_COOKIE,
  cookieOptions: baseCookieOptions,
  getCsrfTokenFromRequest: (req) => req.headers[CSRF_HEADER],
});

function maxAgeUntil(expiresAt, now) {
  return Math.max(0, new Date(expiresAt).getTime() - now.getTime());
}

function readRefreshToken(req) {
  const value = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

// La vigencia de ambas cookies es la caducidad ABSOLUTA restante de la sesión: renovar no
// reinicia siete días. La inactividad se controla en el servidor.
function setRefreshCookie(res, refreshToken, absoluteExpiresAt, now) {
  res.cookie(REFRESH_COOKIE, refreshToken, { ...baseCookieOptions, maxAge: maxAgeUntil(absoluteExpiresAt, now) });
}

// Emite (o reutiliza, si la cookie ya es válida para la misma sesión) el token CSRF.
function issueCsrfToken(req, res, { sessionId, absoluteExpiresAt, now, overwrite = false }) {
  req.csrfSessionId = sessionId;
  return generateCsrfToken(req, res, {
    overwrite,
    cookieOptions: { ...baseCookieOptions, maxAge: maxAgeUntil(absoluteExpiresAt, now) },
  });
}

function isValidCsrf(req, sessionId) {
  req.csrfSessionId = sessionId;
  try {
    return validateRequest(req);
  } catch {
    return false;
  }
}

// Se borran con los mismos atributos con que se crearon (Path, SameSite, Secure, sin Domain).
function clearAuthCookies(res) {
  res.clearCookie(REFRESH_COOKIE, baseCookieOptions);
  res.clearCookie(CSRF_COOKIE, baseCookieOptions);
}

module.exports = {
  COOKIE_PATH,
  CSRF_COOKIE,
  CSRF_HEADER,
  REFRESH_COOKIE,
  clearAuthCookies,
  isValidCsrf,
  issueCsrfToken,
  readRefreshToken,
  setRefreshCookie,
};
