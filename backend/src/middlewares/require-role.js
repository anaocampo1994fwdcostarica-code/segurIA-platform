// Autorización por rol y por organización (tarea 1.6). Se encadenan SIEMPRE después de
// requireAuth(), que deja en req.auth el rol y la organización LEÍDOS DE LA BASE DE DATOS.
// Nunca se consulta un rol, permiso u organización enviado por el cliente.
const AppError = require('../shared/errors/AppError');

const forbidden = () => new AppError(403, 'FORBIDDEN', 'No tiene permisos para realizar esta acción');
// Un recurso de otra organización responde como inexistente: no se revela que existe (IDOR).
const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

/** Denegación por defecto: solo pasan los roles enumerados explícitamente. */
function requireRole(...roles) {
  if (roles.length === 0) throw new TypeError('requireRole exige al menos un rol');
  const allowed = new Set(roles);
  return function requireRoleMiddleware(req, res, next) {
    if (!req.auth) return next(new AppError(401, 'UNAUTHENTICATED', 'Autenticación requerida'));
    return next(allowed.has(req.auth.role) ? undefined : forbidden());
  };
}

/** El gestor debe pertenecer a una organización activa para usar rutas institucionales. */
function requireActiveOrganization() {
  return function requireActiveOrganizationMiddleware(req, res, next) {
    if (req.auth?.role !== 'insurer_manager') return next(forbidden());
    if (!req.auth.organizationId) {
      return next(new AppError(403, 'ORGANIZATION_REQUIRED', 'Su cuenta no está asociada a una aseguradora activa'));
    }
    return next();
  };
}

/**
 * Limita una ruta con :param de organización a la organización del gestor autenticado.
 * platform_admin pasa (administración de metadatos institucionales, nunca datos de asegurados).
 */
function requireOrganizationScope(param = 'organizationId') {
  return function requireOrganizationScopeMiddleware(req, res, next) {
    if (req.auth?.role === 'platform_admin') return next();
    if (req.auth?.role !== 'insurer_manager') return next(forbidden());
    if (!req.auth.organizationId || req.params[param] !== req.auth.organizationId) return next(notFound());
    return next();
  };
}

module.exports = { forbidden, notFound, requireActiveOrganization, requireOrganizationScope, requireRole };
