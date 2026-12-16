// Restricciones de persistencia de sesiones y recuperación (ADR 0010) contra seguria_test.
// Solo datos sintéticos; la limpieza pasa por withTestDatabase (barrera de identidad, R19).
const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { sequelize, User, AuthSession, RefreshToken, PasswordResetToken } = require('../../src/database/models');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');
const { sessionExpiry } = require('../../src/modules/identity-access/auth-session.service');

// La limpieza de la base con cobertura y --detectOpenHandles puede superar los 5 s predeterminados.
jest.setTimeout(30_000);

const EMAIL_DOMAIN = '@auth-persistence.example.test';
const hash = () => crypto.randomBytes(32).toString('hex');
const later = (ms) => new Date(Date.now() + ms);
let user;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: EMAIL_DOMAIN } }, transaction });
    const userIds = users.map((row) => row.id);
    const sessions = await AuthSession.findAll({ where: { userId: userIds }, transaction });
    // Un solo DELETE de la cadena completa: la FK de sucesión es diferida y se verifica al confirmar.
    await RefreshToken.destroy({ where: { sessionId: sessions.map((row) => row.id) }, transaction });
    await AuthSession.destroy({ where: { userId: userIds }, transaction });
    await PasswordResetToken.destroy({ where: { userId: userIds }, transaction });
    await User.destroy({ where: { id: userIds }, transaction });
  });
}

async function newSession(overrides = {}) {
  return AuthSession.create({ userId: user.id, ...sessionExpiry(new Date()), ...overrides });
}

beforeAll(async () => {
  await clear();
  user = await User.create({
    fullName: 'Persona Sintética Sesión',
    email: `persona${EMAIL_DOMAIN}`,
    passwordHash: '$2b$12$abcdefghijklmnopqrstuuJ0r6rYc5sCk2yS0e3H6m7ZqfU8vY1a.',
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
  });
});

afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('auth_sessions', () => {
  test('acepta una sesión coherente y exige motivo controlado al revocar', async () => {
    const session = await newSession();
    await expect(session.update({ revokedAt: new Date() })).rejects.toThrow();
    await expect(session.update({ revokedAt: new Date(), revokedReason: 'stolen' })).rejects.toThrow();
    await session.update({ revokedAt: new Date(), revokedReason: 'logout' });
    expect((await AuthSession.findByPk(session.id)).revokedReason).toBe('logout');
  });

  test('rechaza inactividad posterior a la caducidad absoluta', async () => {
    await expect(newSession({ absoluteExpiresAt: later(60_000), idleExpiresAt: later(120_000) })).rejects.toThrow(
      /auth_sessions_expiry_ck/,
    );
  });
});

describe('refresh_tokens', () => {
  test('rotación transaccional: el sucesor se enlaza y solo queda un token vigente', async () => {
    const session = await newSession();
    const first = await RefreshToken.create({ sessionId: session.id, tokenHash: hash() });
    const successorId = crypto.randomUUID();
    await sequelize.transaction(async (transaction) => {
      await AuthSession.findByPk(session.id, { transaction, lock: transaction.LOCK.UPDATE });
      await first.update({ rotatedAt: new Date(), replacedById: successorId }, { transaction });
      await RefreshToken.create({ id: successorId, sessionId: session.id, tokenHash: hash() }, { transaction });
    });
    const current = await RefreshToken.findAll({ where: { sessionId: session.id, rotatedAt: null } });
    expect(current.map((row) => row.id)).toEqual([successorId]);
    // El token rotado se conserva para detectar reutilización.
    expect(await RefreshToken.findByPk(first.id)).toMatchObject({ replacedById: successorId });
  });

  test('impide dos tokens vigentes en la misma sesión', async () => {
    const session = await newSession();
    await RefreshToken.create({ sessionId: session.id, tokenHash: hash() });
    await expect(RefreshToken.create({ sessionId: session.id, tokenHash: hash() })).rejects.toThrow();
  });

  test('impide hashes duplicados o con formato inválido', async () => {
    const shared = hash();
    await RefreshToken.create({ sessionId: (await newSession()).id, tokenHash: shared });
    await expect(RefreshToken.create({ sessionId: (await newSession()).id, tokenHash: shared })).rejects.toThrow();
    await expect(
      RefreshToken.create({ sessionId: (await newSession()).id, tokenHash: 'Z'.repeat(64) }),
    ).rejects.toThrow(/refresh_tokens_hash_format_ck/);
  });

  test('impide enlazar un sucesor de otra sesión o rotar sin sucesor', async () => {
    const one = await newSession();
    const other = await newSession();
    const token = await RefreshToken.create({ sessionId: one.id, tokenHash: hash() });
    const foreign = await RefreshToken.create({ sessionId: other.id, tokenHash: hash() });
    await expect(
      sequelize.transaction((transaction) =>
        token.update({ rotatedAt: new Date(), replacedById: foreign.id }, { transaction }),
      ),
    ).rejects.toThrow(/refresh_tokens_successor_fk/);
    await expect(token.update({ rotatedAt: new Date() })).rejects.toThrow(/refresh_tokens_rotation_state_ck/);
  });
});

describe('password_reset_tokens', () => {
  const token = (overrides = {}) => ({
    userId: user.id,
    tokenHash: hash(),
    expiresAt: later(30 * 60_000 - 5_000),
    ...overrides,
  });

  test('admite un solo token utilizable por usuario', async () => {
    const active = await PasswordResetToken.create(token());
    await expect(PasswordResetToken.create(token())).rejects.toThrow();
    await active.update({ invalidatedAt: new Date() });
    await PasswordResetToken.create(token());
  });

  test('rechaza vigencias superiores a 30 minutos y estados incompatibles', async () => {
    await expect(PasswordResetToken.create(token({ expiresAt: later(31 * 60_000) }))).rejects.toThrow(
      /password_reset_tokens_state_ck/,
    );
    await expect(PasswordResetToken.create(token({ usedAt: new Date(), invalidatedAt: new Date() }))).rejects.toThrow(
      /password_reset_tokens_state_ck/,
    );
  });
});
