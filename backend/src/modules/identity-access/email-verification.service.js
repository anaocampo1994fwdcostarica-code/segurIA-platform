const audit = require('../platform-administration/audit.service');
const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, EmailVerificationToken, User } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');

const TOKEN_BYTES = 32;
const TOKEN_LENGTH = 43;
const TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;
const RESEND_MAX_EMISSIONS = 5;
const invalidToken = () =>
  new AppError(400, 'INVALID_VERIFICATION_TOKEN', 'El enlace de verificación no es válido o ya no está disponible');
const tokenHash = (token) => crypto.createHash('sha256').update(token, 'utf8').digest('hex');
function generateToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
}
function validateToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalidToken();
}

async function createVerificationToken(userId, { transaction } = {}) {
  const now = new Date();
  await EmailVerificationToken.update(
    { invalidatedAt: now },
    { where: { userId, usedAt: null, invalidatedAt: null }, transaction },
  );
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + TTL_MS);
  await EmailVerificationToken.create({ userId, tokenHash: tokenHash(token), expiresAt }, { transaction });
  return { token, expiresAt };
}

async function verifyEmail(token) {
  validateToken(token);
  return sequelize.transaction(async (transaction) => {
    const candidate = await EmailVerificationToken.findOne({ where: { tokenHash: tokenHash(token) }, transaction });
    if (!candidate) throw invalidToken();
    const user = await User.findByPk(candidate.userId, { transaction, lock: transaction.LOCK.UPDATE });
    const record = await EmailVerificationToken.findOne({
      where: { id: candidate.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (
      !user ||
      !record ||
      record.usedAt ||
      record.invalidatedAt ||
      record.expiresAt <= new Date() ||
      user.status !== 'pending_email_verification'
    )
      throw invalidToken();
    const now = new Date();
    await record.update({ usedAt: now }, { transaction });
    await EmailVerificationToken.update(
      { invalidatedAt: now },
      { where: { userId: user.id, id: { [Op.ne]: record.id }, usedAt: null, invalidatedAt: null }, transaction },
    );
    await user.update({ status: 'active', emailVerifiedAt: now }, { transaction });
    await audit.record({ action: 'auth.email_verified', actorUserId: user.id }, { transaction });
    return { message: 'El correo electrónico fue verificado correctamente.' };
  });
}

async function consumeCapturedVerification(email, token) {
  const normalizedEmail = email.trim().toLowerCase();
  return sequelize.transaction(async (transaction) => {
    const user = await User.findOne({ where: { email: normalizedEmail }, transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.status !== 'pending_email_verification') return false;
    const record = await EmailVerificationToken.findOne({
      where: { userId: user.id, tokenHash: tokenHash(token) },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    return Boolean(record && !record.usedAt && !record.invalidatedAt && record.expiresAt > new Date());
  });
}

async function resendVerification(email) {
  return sequelize.transaction(async (transaction) => {
    const user = await User.findOne({ where: { email }, transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.status !== 'pending_email_verification') return null;
    const now = new Date();
    const latest = await EmailVerificationToken.findOne({
      where: { userId: user.id },
      order: [['createdAt', 'DESC']],
      transaction,
    });
    const emissions = await EmailVerificationToken.count({
      where: { userId: user.id, createdAt: { [Op.gte]: new Date(now.getTime() - RESEND_WINDOW_MS) } },
      transaction,
    });
    // createdAt no distingue el token inicial de un reenvío. Se usa la semántica conservadora:
    // cinco emisiones totales en 24 horas, incluyendo la emisión inicial.
    if (
      (latest && latest.createdAt && now.getTime() - new Date(latest.createdAt).getTime() < RESEND_COOLDOWN_MS) ||
      emissions >= RESEND_MAX_EMISSIONS
    )
      return null;
    const verification = await createVerificationToken(user.id, { transaction });
    return { email: user.email, userId: user.id, ...verification };
  });
}
module.exports = {
  TOKEN_BYTES,
  TOKEN_LENGTH,
  TTL_MS,
  RESEND_COOLDOWN_MS,
  RESEND_MAX_EMISSIONS,
  RESEND_WINDOW_MS,
  createVerificationToken,
  consumeCapturedVerification,
  generateToken,
  resendVerification,
  tokenHash,
  validateToken,
  verifyEmail,
};
