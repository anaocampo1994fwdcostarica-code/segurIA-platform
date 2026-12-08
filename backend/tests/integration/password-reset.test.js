// Recuperación de contraseña y carreras con login/refresh contra seguria_test (bloque B).
// Solo datos sintéticos (@password-reset.example.test); limpieza mediante withTestDatabase.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const { sequelize, AuthSession, PasswordResetToken, User } = require('../../src/database/models');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashOpaqueToken } = require('../../src/modules/identity-access/opaque-token');
const passwordReset = require('../../src/modules/identity-access/password-reset.service');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

jest.setTimeout(30_000);

const DOMAIN = '@password-reset.example.test';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const OLD_PASSWORD = 'frase sintética anterior 2026';
const NEW_PASSWORD = 'nueva frase sintética de prueba';
let oldHash;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = users.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await User.destroy({ where: { id: ids }, transaction });
  });
}

const createUser = (local, overrides = {}) =>
  User.create({
    fullName: 'Persona Sintética Recuperación',
    email: `${local}${DOMAIN}`,
    passwordHash: oldHash,
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
    ...overrides,
  });

const forgot = (email) => request(app).post('/api/auth/forgot-password').set('Origin', ORIGIN).send({ email });
const reset = (token, password = NEW_PASSWORD) =>
  request(app).post('/api/auth/reset-password').set('Origin', ORIGIN).send({ token, password });
const login = (email, password) => request(app).post('/api/auth/login').set('Origin', ORIGIN).send({ email, password });

beforeAll(async () => {
  oldHash = await hashPassword(OLD_PASSWORD);
});
beforeEach(async () => {
  await clear();
  await resetAuthRateLimits();
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('POST /api/auth/forgot-password', () => {
  test('respuesta genérica idéntica para cuenta elegible, inexistente o no elegible', async () => {
    await createUser('elegible');
    await createUser('pendiente', { status: 'pending_email_verification', emailVerifiedAt: null });
    const responses = [
      await forgot(`elegible${DOMAIN}`),
      await forgot(`inexistente${DOMAIN}`),
      await forgot(`pendiente${DOMAIN}`),
    ];
    for (const response of responses) {
      expect(response.status).toBe(202);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual(responses[0].body);
    }
    expect(await PasswordResetToken.count()).toBe(1);
    const [token] = await PasswordResetToken.findAll();
    expect(token.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(token.expiresAt) - new Date(token.createdAt)).toBe(30 * 60 * 1000);
  });

  test('cooldown de 60 s y máximo 5 emisiones en 24 h, sin revelarlo; nuevo token invalida el anterior', async () => {
    const user = await createUser('limites');
    const first = await passwordReset.requestPasswordReset(user.email);
    expect(first).not.toBeNull();
    expect(await passwordReset.requestPasswordReset(user.email)).toBeNull();
    const t0 = Date.now();
    const second = await passwordReset.requestPasswordReset(user.email, new Date(t0 + 61_000));
    expect(second).not.toBeNull();
    const records = await PasswordResetToken.findAll({ where: { userId: user.id } });
    expect(records.filter((row) => !row.usedAt && !row.invalidatedAt)).toHaveLength(1);
    // Token reemplazado: ya no sirve.
    expect((await reset(first.token)).body.error).toBe('INVALID_RESET_TOKEN');
    for (let i = 2; i < 5; i += 1) {
      expect(await passwordReset.requestPasswordReset(user.email, new Date(t0 + 61_000 * (i + 1)))).not.toBeNull();
    }
    expect(await passwordReset.requestPasswordReset(user.email, new Date(t0 + 61_000 * 7))).toBeNull();
    // El límite por cuenta no cambia la respuesta HTTP (el de IP, 3 por 15 min, sí es 429).
    expect((await forgot(user.email)).status).toBe(202);
  });

  test('límite por IP: 3 solicitudes cada 15 minutos', async () => {
    for (let i = 0; i < 3; i += 1) expect((await forgot(`ip-${i}${DOMAIN}`)).status).toBe(202);
    const limited = await forgot(`ip-final${DOMAIN}`);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('FORGOT_PASSWORD_RATE_LIMITED');
  });
});

describe('POST /api/auth/reset-password', () => {
  test('cambia la contraseña, consume el token, revoca todas las sesiones y no inicia sesión', async () => {
    const user = await createUser('cambio');
    const a = await login(user.email, OLD_PASSWORD);
    const b = await login(user.email, OLD_PASSWORD);
    expect([a.status, b.status]).toEqual([200, 200]);
    const issued = await passwordReset.requestPasswordReset(user.email);

    const response = await reset(issued.token);
    expect(response.status).toBe(200);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(Object.keys(response.body)).toEqual(['message']);

    const sessions = await AuthSession.findAll({ where: { userId: user.id } });
    expect(sessions).toHaveLength(2);
    expect(sessions.every((s) => s.revokedReason === 'password_reset')).toBe(true);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${a.body.accessToken}`)).status).toBe(
      401,
    );
    const after = await User.findByPk(user.id);
    expect(after.status).toBe('active');
    expect((await login(user.email, OLD_PASSWORD)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    // Uso único.
    expect((await reset(issued.token)).body.error).toBe('INVALID_RESET_TOKEN');
  });

  test('token inválido, inexistente o vencido → 400 INVALID_RESET_TOKEN; contraseña débil → 400', async () => {
    const user = await createUser('invalido');
    for (const token of ['corto', 'a'.repeat(43)]) {
      const response = await reset(token);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_RESET_TOKEN');
    }
    const issued = await passwordReset.requestPasswordReset(user.email);
    const weak = await reset(issued.token, 'ab'.repeat(10));
    expect(weak.status).toBe(400);
    expect(weak.body.error).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(weak.body)).not.toContain(issued.token);

    await sequelize.query(
      `UPDATE password_reset_tokens SET created_at = now() - interval '40 minutes',
         expires_at = now() - interval '10 minutes' WHERE token_hash = :hash`,
      { replacements: { hash: hashOpaqueToken(issued.token) } },
    );
    expect((await reset(issued.token)).body.error).toBe('INVALID_RESET_TOKEN');
    expect((await User.findByPk(user.id)).passwordHash).toBe(oldHash);
  });

  test('dos consumos simultáneos del mismo token: solo uno tiene éxito', async () => {
    const user = await createUser('doble');
    const issued = await passwordReset.requestPasswordReset(user.email);
    const results = await Promise.all([reset(issued.token), reset(issued.token, 'otra nueva frase sintética')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const record = await PasswordResetToken.findOne({ where: { userId: user.id } });
    expect(record.usedAt).not.toBeNull();
  });
});

describe('carreras con restablecimiento', () => {
  test('login y refresh concurrentes con un restablecimiento no dejan sesiones vivas con la contraseña anterior', async () => {
    const user = await createUser('carrera');
    const existing = await login(user.email, OLD_PASSWORD);
    const jar = existing.headers['set-cookie'].map((line) => line.split(';')[0]).join('; ');
    const issued = await passwordReset.requestPasswordReset(user.email);

    const [loginResult, refreshResult, resetResult] = await Promise.all([
      login(user.email, OLD_PASSWORD),
      request(app)
        .post('/api/auth/refresh')
        .set('Origin', ORIGIN)
        .set('Cookie', jar)
        .set('x-csrf-token', existing.body.csrfToken),
      reset(issued.token),
    ]);
    expect(resetResult.status).toBe(200);
    expect([200, 401]).toContain(loginResult.status);
    expect([200, 401]).toContain(refreshResult.status);
    // Pase lo que pase con el orden, ninguna sesión creada o renovada sobrevive.
    expect(await AuthSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
    if (loginResult.status === 200) {
      const meResponse = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginResult.body.accessToken}`);
      expect(meResponse.status).toBe(401);
    }
  });
});
