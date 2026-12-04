// Política de sesiones (ADR 0010). Una sesión es la familia de refresh tokens.
// - Caducidad absoluta: 7 días desde el inicio de sesión; ninguna renovación la extiende.
// - Inactividad: 30 minutos. Solo la actividad autenticada real (require-auth) la extiende;
//   la renovación del access token (refresh, bloque B) NO actualiza last_used_at, de modo que
//   una pestaña abierta que solo renueva en segundo plano no mantiene viva una sesión inactiva.
// - Para no escribir en cada petición, last_used_at se actualiza como máximo una vez por minuto.
const { ConnectionError, Op, TimeoutError } = require('sequelize');
const { AuthSession, User } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { unauthenticated } = require('./access-token.service');

const SESSION_ABSOLUTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000;
const ACTIVITY_TOUCH_INTERVAL_MS = 60 * 1000;

function isDatabaseUnavailable(error) {
  return error instanceof ConnectionError || error instanceof TimeoutError;
}

function serviceUnavailable() {
  return new AppError(503, 'SERVICE_UNAVAILABLE', 'Servicio no disponible temporalmente');
}

async function guardDatabase(operation) {
  try {
    return await operation();
  } catch (error) {
    if (isDatabaseUnavailable(error)) throw serviceUnavailable();
    throw error;
  }
}

function sessionExpiry(now) {
  const absoluteExpiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_TTL_MS);
  return { absoluteExpiresAt, idleExpiresAt: nextIdleExpiry(now, absoluteExpiresAt) };
}

function nextIdleExpiry(now, absoluteExpiresAt) {
  return new Date(Math.min(now.getTime() + SESSION_IDLE_TTL_MS, new Date(absoluteExpiresAt).getTime()));
}

function isSessionExpired(session, now) {
  return new Date(session.absoluteExpiresAt) <= now || new Date(session.idleExpiresAt) <= now;
}

async function revokeExpiredSession(sessionId, now) {
  await AuthSession.update({ revokedAt: now, revokedReason: 'expired' }, { where: { id: sessionId, revokedAt: null } });
}

async function touchSessionActivity(session, now) {
  if (now.getTime() - new Date(session.lastUsedAt).getTime() < ACTIVITY_TOUCH_INTERVAL_MS) return;
  await AuthSession.update(
    { lastUsedAt: now, idleExpiresAt: nextIdleExpiry(now, session.absoluteExpiresAt) },
    {
      where: {
        id: session.id,
        revokedAt: null,
        lastUsedAt: { [Op.lt]: new Date(now.getTime() - ACTIVITY_TOUCH_INTERVAL_MS) },
        idleExpiresAt: { [Op.gt]: now },
        absoluteExpiresAt: { [Op.gt]: now },
      },
    },
  );
}

// Resuelve el contexto autenticado de un access token ya verificado criptográficamente.
// Cualquier incoherencia responde el mismo 401; la indisponibilidad de PostgreSQL responde 503.
async function resolveAccessSession({ userId, sessionId }, now = new Date()) {
  const session = await guardDatabase(() =>
    AuthSession.findByPk(sessionId, {
      include: [{ model: User, as: 'user', attributes: ['id', 'role', 'status', 'emailVerifiedAt'] }],
    }),
  );
  if (!session || !session.user || session.userId !== userId || session.user.id !== userId) {
    throw unauthenticated('session');
  }
  if (session.revokedAt) throw unauthenticated('revoked');
  if (isSessionExpired(session, now)) {
    await guardDatabase(() => revokeExpiredSession(session.id, now));
    throw unauthenticated('expired-session');
  }
  if (session.user.status !== 'active' || !session.user.emailVerifiedAt) throw unauthenticated('user');
  await guardDatabase(() => touchSessionActivity(session, now));
  return { userId, sessionId, role: session.user.role };
}

module.exports = {
  ACTIVITY_TOUCH_INTERVAL_MS,
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
  guardDatabase,
  isDatabaseUnavailable,
  isSessionExpired,
  nextIdleExpiry,
  resolveAccessSession,
  sessionExpiry,
};
