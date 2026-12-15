// AccessContext (tarea 1.7, ADR 0008, arquitectura §11).
// Contrato único de autorización que reciben los services que leen o modifican datos.
// - Se construye SOLO en el servidor a partir de req.auth, que requireAuth deja con identidad,
//   sesión, rol y organización LEÍDOS DE LA BASE DE DATOS. No consulta la base de nuevo.
// - Nunca toma identificadores, roles, permisos ni propietarios del cuerpo, la consulta o las
//   cabeceras de la petición.
// - Denegación por defecto: cualquier combinación no enumerada aquí se rechaza.
// - platform_admin NO es un permiso universal de lectura: nunca accede a contenido privado.
const AppError = require('../errors/AppError');

const ROLES = Object.freeze(['insured', 'insurer_manager', 'platform_admin']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Clasificación de la información (ADR 0008 + información pública). */
const CLASSIFICATIONS = Object.freeze({
  PUBLIC: 'public',
  INSTITUTIONAL: 'institutional_document',
  INDIVIDUAL_POLICY: 'individual_policy',
  PERSONAL_PRIVATE: 'personal_private',
});
const PRIVATE_CLASSIFICATIONS = new Set([CLASSIFICATIONS.INDIVIDUAL_POLICY, CLASSIFICATIONS.PERSONAL_PRIVATE]);

/** Acciones previstas. Cualquier otra se deniega. */
const ACTIONS = Object.freeze({ READ: 'read', MANAGE: 'manage', READ_METADATA: 'read_metadata' });

/** Umbral mínimo de asegurados distintos para publicar un agregado institucional (§11.1). */
const AGGREGATE_MIN_COHORT = 5;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');

/**
 * Construye el contexto inmutable a partir de req.auth. Si el origen no tiene la forma
 * esperada se responde 401 (nunca se completa con valores por defecto).
 */
function buildAccessContext(auth) {
  const valid =
    auth &&
    typeof auth === 'object' &&
    typeof auth.userId === 'string' &&
    UUID.test(auth.userId) &&
    typeof auth.sessionId === 'string' &&
    UUID.test(auth.sessionId) &&
    ROLES.includes(auth.role) &&
    (auth.organizationId === null ||
      auth.organizationId === undefined ||
      (typeof auth.organizationId === 'string' && UUID.test(auth.organizationId)));
  if (!valid) throw new AppError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
  // Solo un gestor conserva organización: cualquier otro rol queda sin alcance institucional.
  const organizationId = auth.role === 'insurer_manager' ? (auth.organizationId ?? null) : null;
  return Object.freeze({
    userId: auth.userId,
    sessionId: auth.sessionId,
    role: auth.role,
    organizationId,
  });
}

const decision = (allowed, reason) => Object.freeze({ allowed, reason });

/**
 * Decide si el contexto puede ejecutar `action` sobre un recurso descrito por su
 * clasificación y su dueño (owner_user_id u organization_id), tal como están EN LA BASE.
 * Devuelve { allowed, reason }; `reason` es interna (pruebas y trazas), no se envía al cliente.
 */
function authorize(ctx, action, resource) {
  if (!ctx || !Object.isFrozen(ctx) || !ROLES.includes(ctx.role)) return decision(false, 'invalid_context');
  if (!Object.values(ACTIONS).includes(action)) return decision(false, 'unknown_action');
  if (!resource || typeof resource !== 'object') return decision(false, 'unknown_resource');
  const { classification, ownerUserId, organizationId, published } = resource;

  if (classification === CLASSIFICATIONS.PUBLIC) {
    return action === ACTIONS.READ ? decision(true, 'public') : decision(false, 'public_read_only');
  }

  if (PRIVATE_CLASSIFICATIONS.has(classification)) {
    // Solo el asegurado dueño. Gestor y administrador: denegado SIEMPRE (también metadatos).
    if (ctx.role !== 'insured') return decision(false, 'private_role_denied');
    if (!ownerUserId || ownerUserId !== ctx.userId) return decision(false, 'not_owner');
    return action === ACTIONS.READ_METADATA || action === ACTIONS.READ || action === ACTIONS.MANAGE
      ? decision(true, 'owner')
      : decision(false, 'unknown_action');
  }

  if (classification === CLASSIFICATIONS.INSTITUTIONAL) {
    if (!organizationId) return decision(false, 'missing_organization');
    if (ctx.role === 'insurer_manager') {
      return ctx.organizationId && ctx.organizationId === organizationId
        ? decision(true, 'organization_member')
        : decision(false, 'other_organization');
    }
    if (ctx.role === 'platform_admin') {
      return action === ACTIONS.READ_METADATA ? decision(true, 'admin_metadata') : decision(false, 'admin_content');
    }
    // Asegurado: solo lectura de lo publicado.
    return action === ACTIONS.READ && published === true
      ? decision(true, 'published_institutional')
      : decision(false, 'insured_institutional_denied');
  }

  return decision(false, 'unknown_classification');
}

/** Igual que authorize, pero lanza 404 (no revela existencia, previene IDOR). */
function assertAccess(ctx, action, resource) {
  if (!authorize(ctx, action, resource).allowed) throw notFound();
  return resource;
}

/**
 * Filtro obligatorio para consultas de recursos propios del asegurado: el dueño SIEMPRE sale
 * del contexto. Cualquier rol distinto de insured no tiene recursos privados que consultar.
 */
function ownerScope(ctx, column = 'userId') {
  if (!ctx || ctx.role !== 'insured') throw notFound();
  return { [column]: ctx.userId };
}

/** Filtro de alcance institucional para el gestor de una organización activa. */
function organizationScope(ctx, column = 'organizationId') {
  if (!ctx || ctx.role !== 'insurer_manager' || !ctx.organizationId) throw notFound();
  return { [column]: ctx.organizationId };
}

/** Un agregado solo se publica si su cohorte alcanza el umbral; si no, se suprime. */
function canPublishAggregate(ctx, organizationId, cohortSize) {
  if (!ctx || !Number.isInteger(cohortSize) || cohortSize < AGGREGATE_MIN_COHORT) return false;
  if (ctx.role === 'platform_admin') return true;
  return ctx.role === 'insurer_manager' && !!ctx.organizationId && ctx.organizationId === organizationId;
}

/** Middleware: deja req.accessContext a partir de req.auth (siempre después de requireAuth). */
function attachAccessContext() {
  return function attachAccessContextMiddleware(req, res, next) {
    try {
      // ADR 0035: solo un contexto nacido de una solicitud autenticada cuenta como acción de persona.
      req.accessContext = Object.freeze({ ...buildAccessContext(req.auth), initiator: 'person' });
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  ACTIONS,
  AGGREGATE_MIN_COHORT,
  CLASSIFICATIONS,
  assertAccess,
  attachAccessContext,
  authorize,
  buildAccessContext,
  canPublishAggregate,
  organizationScope,
  ownerScope,
};
