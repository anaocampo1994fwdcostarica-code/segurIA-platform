// Recuperación de contraseña (ADR 0010, tarea 1.5 bloque B).
// Token opaco de 32 bytes (base64url), solo su SHA-256 en la base, vigencia de 30 minutos,
// uso único y un solo token utilizable por usuario (índice único parcial).
// Orden de bloqueos: users FOR UPDATE → password_reset_tokens FOR UPDATE → auth_sessions
// (ver auth.service.js). Solicitudes y consumos del mismo usuario quedan serializados.
const audit = require('../platform-administration/audit.service');
const { Op } = require('sequelize');
const { sequelize, AuthSession, PasswordResetToken, User } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { guardDatabase } = require('./auth-session.service');
const lockedNow = (now) => new Date(Math.max(now.getTime(), Date.now()));
const { generateOpaqueToken, hashOpaqueToken, isOpaqueToken } = require('./opaque-token');
const { hashPassword } = require('./password.service');

const RESET_TTL_MS = 30 * 60 * 1000;
const RESET_COOLDOWN_MS = 60 * 1000;
const RESET_WINDOW_MS = 24 * 60 * 60 * 1000;
const RESET_MAX_EMISSIONS = 5;

const invalidResetToken = () =>
  new AppError(400, 'INVALID_RESET_TOKEN', 'El enlace de recuperación no es válido o ya no está disponible');

// Devuelve los datos para el correo, o null si no corresponde emitir (cuenta inexistente,
// no elegible, en enfriamiento o con el máximo diario). El llamador responde lo mismo
// en todos los casos.
async function requestPasswordReset(email, now = new Date()) {
  return guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      const user = await User.findOne({ where: { email }, transaction, lock: transaction.LOCK.UPDATE });
      if (!user || user.status !== 'active' || !user.emailVerifiedAt) return null;
      now = lockedNow(now);
      const latest = await PasswordResetToken.findOne({
        where: { userId: user.id },
        order: [['createdAt', 'DESC']],
        transaction,
      });
      if (latest && now.getTime() - new Date(latest.createdAt).getTime() < RESET_COOLDOWN_MS) return null;
      const emissions = await PasswordResetToken.count({
        where: { userId: user.id, createdAt: { [Op.gte]: new Date(now.getTime() - RESET_WINDOW_MS) } },
        transaction,
      });
      if (emissions >= RESET_MAX_EMISSIONS) return null;

      await PasswordResetToken.update(
        { invalidatedAt: now },
        { where: { userId: user.id, usedAt: null, invalidatedAt: null }, transaction },
      );
      const token = generateOpaqueToken();
      const expiresAt = new Date(now.getTime() + RESET_TTL_MS);
      await PasswordResetToken.create(
        { userId: user.id, tokenHash: hashOpaqueToken(token), expiresAt, createdAt: now },
        { transaction },
      );
      return { to: user.email, userId: user.id, token, expiresAt, issuedAt: now };
    }),
  );
}

function isUsable(record, now) {
  return Boolean(record && !record.usedAt && !record.invalidatedAt && new Date(record.expiresAt) > now);
}

// Cambia la contraseña, consume el token, invalida los demás y revoca TODAS las sesiones.
// No cambia el estado de la cuenta, no verifica el correo y no inicia sesión.
async function resetPassword({ token, password }, now = new Date()) {
  if (!isOpaqueToken(token)) throw invalidResetToken();
  const tokenHash = hashOpaqueToken(token);
  const candidate = await guardDatabase(() => PasswordResetToken.findOne({ where: { tokenHash } }));
  if (!isUsable(candidate, now)) throw invalidResetToken();
  // bcrypt (costoso) fuera de la transacción; la política ya fue validada por el esquema.
  const passwordHash = await hashPassword(password);

  await guardDatabase(() =>
    sequelize.transaction(async (transaction) => {
      const user = await User.findByPk(candidate.userId, { transaction, lock: transaction.LOCK.UPDATE });
      const record = await PasswordResetToken.findOne({
        where: { id: candidate.id },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      // Un consumo concurrente del mismo token ya lo marcó como usado: este falla.
      now = lockedNow(now);
      if (!user || !isUsable(record, now)) throw invalidResetToken();
      await user.update({ passwordHash }, { transaction });
      await record.update({ usedAt: now }, { transaction });
      await PasswordResetToken.update(
        { invalidatedAt: now },
        { where: { userId: user.id, id: { [Op.ne]: record.id }, usedAt: null, invalidatedAt: null }, transaction },
      );
      await AuthSession.update(
        { revokedAt: now, revokedReason: 'password_reset' },
        { where: { userId: user.id, revokedAt: null }, transaction },
      );
      await audit.record(
        { action: 'auth.password_reset.completed', actorUserId: user.id, actorRole: user.role },
        { transaction },
      );
    }),
  );
  return { message: 'La contraseña fue actualizada. Inicie sesión con la nueva contraseña.' };
}

// Solo para la captura manual: confirma que el token capturado sigue siendo el utilizable
// del destinatario, sin consumirlo.
async function isCapturedPasswordResetUsable(email, token, now = new Date()) {
  if (!isOpaqueToken(token)) return false;
  const user = await User.findOne({ where: { email: email.trim().toLowerCase() } });
  if (!user) return false;
  const record = await PasswordResetToken.findOne({ where: { userId: user.id, tokenHash: hashOpaqueToken(token) } });
  return isUsable(record, now);
}

module.exports = {
  RESET_COOLDOWN_MS,
  RESET_MAX_EMISSIONS,
  RESET_TTL_MS,
  RESET_WINDOW_MS,
  isCapturedPasswordResetUsable,
  requestPasswordReset,
  resetPassword,
};
