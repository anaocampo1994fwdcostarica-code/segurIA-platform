// Inicio de sesión, renovación, cierre e identidad (ADR 0010, tarea 1.5 bloque B).
//
// ORDEN DE BLOQUEOS (igual en todas las operaciones, evita interbloqueos):
//   1. users        (login y restablecimiento: FOR UPDATE; refresh: FOR SHARE)
//   2. auth_sessions (FOR UPDATE)
//   3. refresh_tokens / password_reset_tokens (FOR UPDATE)
// Las operaciones de una sola fila (logout, registro de actividad, expiración) bloquean
// únicamente la sesión y nunca esperan después a users, por lo que no forman ciclos.
const { getMembershipOrganization } = require('../organizations/organization.service');
const audit = require('../platform-administration/audit.service');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { sequelize, AuthSession, RefreshToken, User } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ACCESS_TOKEN_TTL_SECONDS, createAccessToken, unauthenticated } = require('./access-token.service');
const { guardDatabase, isSessionExpired, sessionExpiry } = require('./auth-session.service');
const { generateOpaqueToken, hashOpaqueToken, isOpaqueToken } = require('./opaque-token');
const { BCRYPT_ROUNDS, comparePassword } = require('./password.service');

const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');

// Hash ficticio con el mismo factor de trabajo: un correo inexistente cuesta lo mismo que
// una contraseña incorrecta. Se calcula una vez por proceso a partir de bytes aleatorios.
let dummyHashPromise;
function dummyHash() {
  dummyHashPromise ??= bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
  return dummyHashPromise;
}
// Se precalcula al cargar el módulo: la primera petición no paga dos operaciones bcrypt.
dummyHash();

// Marca temporal tomada YA BAJO BLOQUEO: posterior a cualquier fila confirmada por una
// operación concurrente, así nunca viola las restricciones temporales de la base
// (p. ej. revoked_at >= created_at) por haberse tomado antes de bcrypt o de la espera.
const lockedNow = (now) => new Date(Math.max(now.getTime(), Date.now()));

const canAuthenticate = (user) => Boolean(user && user.status === 'active' && user.emailVerifiedAt);
const publicUser = (user) => ({ id: user.id, fullName: user.fullName, role: user.role });

function issueSessionTokens({ user, session, refreshToken }) {
  return {
    accessToken: createAccessToken({ userId: user.id, sessionId: session.id, role: user.role }),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    session: { id: session.id, absoluteExpiresAt: session.absoluteExpiresAt },
    user: publicUser(user),
  };
}

async function login({ email, password }, now = new Date()) {
  const candidate = await guardDatabase(() => User.findOne({ where: { email } }));
  // La comparación se hace SIEMPRE (con el hash real o el ficticio) y el estado se revisa
  // después: inexistente, contraseña incorrecta o estado no autorizado responden igual.
  const comparedHash = candidate ? candidate.passwordHash : await dummyHash();
  const matches = await comparePassword(password, comparedHash);
  if (!candidate || !matches || !canAuthenticate(candidate)) {
    // Sin actor ni correo: un intento fallido no identifica a nadie.
    await audit.record({ action: 'auth.login', outcome: 'denied', actorUserId: null, actorRole: null });
    throw invalidCredentials();
  }

  return guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      // Releer con bloqueo: si un restablecimiento cambió la contraseña o el estado cambió
      // entre la comparación y este punto, no se crea la sesión. Si el restablecimiento
      // llega después, esta sesión ya existe y será revocada por él.
      const user = await User.findByPk(candidate.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!user || user.passwordHash !== comparedHash || !canAuthenticate(user)) throw invalidCredentials();
      now = lockedNow(now);
      const session = await AuthSession.create(
        { userId: user.id, createdAt: now, lastUsedAt: now, ...sessionExpiry(now) },
        { transaction },
      );
      const refreshToken = generateOpaqueToken();
      await RefreshToken.create(
        { sessionId: session.id, tokenHash: hashOpaqueToken(refreshToken), createdAt: now },
        { transaction },
      );
      await audit.record({ action: 'auth.login', actorUserId: user.id, actorRole: user.role }, { transaction });
      return issueSessionTokens({ user, session, refreshToken });
    }),
  );
}

// Localiza (sin bloqueos) la sesión a la que pertenece una cookie de refresh, vigente o
// rotada. Sirve para vincular la validación CSRF a la sesión antes de modificar nada.
async function findCookieSession(refreshToken) {
  if (!isOpaqueToken(refreshToken)) return null;
  const token = await guardDatabase(() =>
    RefreshToken.findOne({
      where: { tokenHash: hashOpaqueToken(refreshToken) },
      include: [{ model: AuthSession, as: 'session' }],
    }),
  );
  if (!token || !token.session) return null;
  return { session: token.session, current: token.rotatedAt === null };
}

function isSessionActive(session, now) {
  return !session.revokedAt && !isSessionExpired(session, now);
}

function isSessionUsable(session, user, now) {
  return isSessionActive(session, now) && canAuthenticate(user);
}

// Sesión válida para GET /csrf: token vigente, sesión activa y usuario autorizado.
// No modifica nada: no renueva, no registra actividad y no revoca.
async function resolveCsrfSession(refreshToken, now = new Date()) {
  const found = await findCookieSession(refreshToken);
  if (!found || !found.current) throw unauthenticated('csrf-session');
  const user = await guardDatabase(() => User.findByPk(found.session.userId));
  if (!isSessionUsable(found.session, user, now)) throw unauthenticated('csrf-session');
  return found.session;
}

// Rotación estricta. Devuelve { outcome: 'rotated', ... } o { outcome: 'rejected', reason }.
// Las revocaciones (reuse, expired) se CONFIRMAN dentro de la transacción y el error HTTP se
// produce fuera de ella, de modo que un 401 nunca deshace la revocación.
async function rotateRefreshToken({ refreshToken, sessionId, userId }, now = new Date()) {
  const tokenHash = hashOpaqueToken(refreshToken);
  const result = await guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      const user = await User.findByPk(userId, { transaction, lock: transaction.LOCK.SHARE });
      const session = await AuthSession.findByPk(sessionId, { transaction, lock: transaction.LOCK.UPDATE });
      const token = await RefreshToken.findOne({
        where: { tokenHash, sessionId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      now = lockedNow(now);
      if (!user || !session || !token || session.userId !== user.id || session.revokedAt) {
        return { outcome: 'rejected', reason: 'session' };
      }
      if (isSessionExpired(session, now)) {
        await session.update({ revokedAt: now, revokedReason: 'expired' }, { transaction });
        return { outcome: 'rejected', reason: 'expired-session' };
      }
      if (token.rotatedAt) {
        // Token ya rotado: reutilización. Se revoca la familia completa (rotación estricta).
        await session.update({ revokedAt: now, revokedReason: 'reuse' }, { transaction });
        await audit.record(
          { action: 'auth.refresh_reuse', outcome: 'denied', actorUserId: user.id, actorRole: user.role },
          { transaction },
        );
        return { outcome: 'rejected', reason: 'reuse' };
      }
      if (!canAuthenticate(user)) return { outcome: 'rejected', reason: 'user' };

      const successorId = crypto.randomUUID();
      const successor = generateOpaqueToken();
      await token.update({ rotatedAt: now, replacedById: successorId }, { transaction });
      await RefreshToken.create(
        { id: successorId, sessionId, tokenHash: hashOpaqueToken(successor), createdAt: now },
        { transaction },
      );
      // Sin last_used_at ni idle_expires_at: renovar NO es actividad.
      return { outcome: 'rotated', ...issueSessionTokens({ user, session, refreshToken: successor }) };
    }),
  );
  if (result.outcome !== 'rotated') throw unauthenticated(result.reason);
  return result;
}

// Revoca la sesión con motivo logout. Idempotente: si ya estaba revocada no cambia nada.
async function revokeSession(sessionId, now = new Date(), userId = null) {
  const [count] = await guardDatabase(() =>
    AuthSession.update({ revokedAt: now, revokedReason: 'logout' }, { where: { id: sessionId, revokedAt: null } }),
  );
  if (count) await audit.record({ action: 'auth.logout', actorUserId: userId });
}

async function getIdentity(userId) {
  const user = await guardDatabase(() =>
    User.findByPk(userId, { attributes: ['id', 'fullName', 'email', 'role', 'status'] }),
  );
  if (!user) throw unauthenticated('user');
  // Tarea 1.6: el gestor ve los metadatos de su organización; los demás roles, null.
  const organization = user.role === 'insurer_manager' ? await getMembershipOrganization(user.id) : null;
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    status: user.status,
    organization,
  };
}

module.exports = {
  lockedNow,
  findCookieSession,
  getIdentity,
  isSessionActive,
  login,
  resolveCsrfSession,
  revokeSession,
  rotateRefreshToken,
};
