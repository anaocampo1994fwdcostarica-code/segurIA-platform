// Verificación de origen para las operaciones de /api/auth que cambian estado (ADR 0010).
// - Origin presente: debe coincidir EXACTAMENTE con la lista permitida; "null" se rechaza.
// - Origin ausente:
//     · requireOrigin=true (refresh, logout: operaciones que dependen de cookies) → 403.
//       Los navegadores envían Origin en toda petición POST, incluso del mismo origen.
//     · requireOrigin=false (login, recuperación: no dependen de cookies) → se admite, para
//       clientes autorizados que no son navegadores (pruebas, herramientas). Un ataque de
//       login CSRF requiere un navegador, que siempre envía Origin.
// - Sec-Fetch-Site (defensa adicional): si el navegador lo envía, debe ser same-origin.
// SameSite y CORS son defensas complementarias, no sustitutos.
const AppError = require('../shared/errors/AppError');
const security = require('../config/security');

const forbidden = () => new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origen de la solicitud no permitido');

function requireTrustedOrigin({ requireOrigin = false, allowedOrigins = security.CORS_ALLOWED_ORIGINS } = {}) {
  const allowed = new Set(allowedOrigins);
  return function requireTrustedOriginMiddleware(req, res, next) {
    const origin = req.get('origin');
    if (origin === undefined) {
      if (requireOrigin) return next(forbidden());
    } else if (!allowed.has(origin)) {
      return next(forbidden());
    }
    const fetchSite = req.get('sec-fetch-site');
    if (fetchSite !== undefined && fetchSite !== 'same-origin') return next(forbidden());
    return next();
  };
}

module.exports = requireTrustedOrigin;
