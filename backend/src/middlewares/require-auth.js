// Autenticación de rutas protegidas (ADR 0010).
// Exige "Authorization: Bearer <jwt>", verifica el token (HS256, iss, aud, exp, claims) y
// consulta en cada petición la sesión y el estado del usuario: un logout, un restablecimiento
// de contraseña o una suspensión surten efecto inmediato aunque el JWT no haya vencido.
// Deja en req.auth { userId, sessionId, role } con el rol LEÍDO DE LA BASE DE DATOS.
const { unauthenticated, verifyAccessToken } = require('../modules/identity-access/access-token.service');
const { resolveAccessSession } = require('../modules/identity-access/auth-session.service');

const BEARER = /^Bearer ([^\s]+)$/;

function requireAuth({ resolveSession = resolveAccessSession, now = () => new Date() } = {}) {
  return async function requireAuthMiddleware(req, res, next) {
    try {
      const match = BEARER.exec(req.get('authorization') ?? '');
      if (!match) throw unauthenticated('missing');
      const claims = verifyAccessToken(match[1]);
      req.auth = Object.freeze(await resolveSession(claims, now()));
      res.set('Cache-Control', 'no-store');
      return next();
    } catch (error) {
      if (error?.status === 401) res.set('WWW-Authenticate', 'Bearer');
      return next(error);
    }
  };
}

module.exports = requireAuth;
