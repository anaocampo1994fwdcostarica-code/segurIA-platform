// Flujo HTTP de sesión con modelos simulados: ramas de error, 503 y contratos de respuesta.
// Las garantías transaccionales reales se prueban contra PostgreSQL en tests/integration.
const transaction = { LOCK: { UPDATE: 'UPDATE', SHARE: 'SHARE' } };
// La auditoría se prueba contra PostgreSQL (tests/integration/audit.test.js).
jest.mock('../../src/modules/platform-administration/audit.service', () => ({
  ...jest.requireActual('../../src/modules/platform-administration/audit.service'),
  record: jest.fn(),
}));
jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: jest.fn((callback) => callback(transaction)) },
  User: { findOne: jest.fn(), findByPk: jest.fn() },
  AuthSession: { create: jest.fn(), findByPk: jest.fn(), update: jest.fn() },
  RefreshToken: { findOne: jest.fn(), create: jest.fn() },
  PasswordResetToken: { findOne: jest.fn(), count: jest.fn(), update: jest.fn(), create: jest.fn() },
}));
jest.mock('../../src/modules/notifications/notifications.service', () => ({
  withEmailEmissionLock: jest.fn((email, operation) => operation()),
  sendPasswordResetEmail: jest.fn().mockResolvedValue({ disabled: true }),
}));

const bcrypt = require('bcrypt');
const express = require('express');
const request = require('supertest');
const { ConnectionError } = require('sequelize');
const models = require('../../src/database/models');
const notifications = require('../../src/modules/notifications/notifications.service');
const errorHandler = require('../../src/middlewares/error-handler');
const { resetAuthRateLimits, sessionRouter } = require('../../src/modules/identity-access/auth.routes');
const { createAccessToken } = require('../../src/modules/identity-access/access-token.service');
const { generateOpaqueToken } = require('../../src/modules/identity-access/opaque-token');
const passwordReset = require('../../src/modules/identity-access/password-reset.service');

const ORIGIN = 'http://localhost:5173';
const userId = '00000000-0000-4000-8000-0000000000a1';
const sessionId = '00000000-0000-4000-8000-0000000000b1';
const PASSWORD = 'frase sintética de acceso 2026';
let passwordHash;

const app = express();
app.use(express.json());
app.use('/api/auth', sessionRouter);
app.use(errorHandler);

const later = (ms) => new Date(Date.now() + ms);
function user(overrides = {}) {
  return {
    id: userId,
    fullName: 'Persona Sintética',
    email: 'persona@example.test',
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
    passwordHash,
    update: jest.fn(),
    ...overrides,
  };
}
function session(overrides = {}) {
  return {
    id: sessionId,
    userId,
    revokedAt: null,
    idleExpiresAt: later(60_000),
    absoluteExpiresAt: later(3_600_000),
    update: jest.fn(),
    ...overrides,
  };
}
const dbDown = () => new ConnectionError(new Error('down'));

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});
beforeEach(async () => {
  await resetAuthRateLimits();
  models.sequelize.transaction.mockImplementation((callback) => callback(transaction));
  models.AuthSession.update.mockResolvedValue([1]);
});

const post = (path) => request(app).post(`/api/auth${path}`).set('Origin', ORIGIN);

async function loginOk() {
  models.User.findOne.mockResolvedValue(user());
  models.User.findByPk.mockResolvedValue(user());
  models.AuthSession.create.mockImplementation(async (values) => ({ id: sessionId, ...values }));
  models.RefreshToken.create.mockResolvedValue({});
  const response = await post('/login').send({ email: 'Persona@Example.test', password: PASSWORD });
  expect(response.status).toBe(200);
  const jar = response.headers['set-cookie'].map((line) => line.split(';')[0]).join('; ');
  return { response, jar };
}

describe('login', () => {
  test('normaliza el correo y emite access token, CSRF y cookies', async () => {
    const { response } = await loginOk();
    expect(models.User.findOne).toHaveBeenCalledWith({ where: { email: 'persona@example.test' } });
    expect(response.body).toMatchObject({ expiresIn: 900, user: { id: userId, role: 'insured' } });
  });

  test('una contraseña cambiada entre la comparación y el bloqueo no crea sesión', async () => {
    models.User.findOne.mockResolvedValue(user());
    models.User.findByPk.mockResolvedValue(
      user({ passwordHash: '$2b$04$otrohashdistintootrohashdistintootrohashdistinto12' }),
    );
    const response = await post('/login').send({ email: 'persona@example.test', password: PASSWORD });
    expect(response.status).toBe(401);
    expect(models.AuthSession.create).not.toHaveBeenCalled();
  });

  test('usuario inexistente compara contra el hash ficticio y responde 401', async () => {
    models.User.findOne.mockResolvedValue(null);
    const compare = jest.spyOn(bcrypt, 'compare');
    const response = await post('/login').send({ email: 'nadie@example.test', password: PASSWORD });
    expect(response.status).toBe(401);
    expect(compare).toHaveBeenCalledWith(PASSWORD, expect.stringMatching(/^\$2b\$12\$/));
  }, 15_000);

  test('PostgreSQL no disponible → 503', async () => {
    models.User.findOne.mockRejectedValue(dbDown());
    const response = await post('/login').send({ email: 'persona@example.test', password: PASSWORD });
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('refresh, csrf y logout', () => {
  function tokenRecord(overrides = {}) {
    return { sessionId, rotatedAt: null, session: session(), update: jest.fn(), ...overrides };
  }

  test('rota con CSRF válido y rechaza sin cookie', async () => {
    const { response, jar } = await loginOk();
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord());
    models.AuthSession.findByPk.mockResolvedValue(session());
    const ok = await post('/refresh').set('Cookie', jar).set('x-csrf-token', response.body.csrfToken);
    expect(ok.status).toBe(200);
    expect(models.RefreshToken.create).toHaveBeenCalled();
    expect((await post('/refresh')).status).toBe(401);
  });

  test.each([
    ['sesión revocada', () => session({ revokedAt: new Date() }), undefined, 'session'],
    ['sesión expirada', () => session({ idleExpiresAt: later(-1) }), { revokedReason: 'expired' }, 'expired'],
    ['token rotado', () => session(), { revokedReason: 'reuse' }, 'reuse'],
    ['usuario suspendido', () => session(), undefined, 'user'],
  ])('%s → 401 y borra cookies', async (_, makeSession, revocation, kind) => {
    const { response, jar } = await loginOk();
    const current = makeSession();
    models.AuthSession.findByPk.mockResolvedValue(current);
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord({ rotatedAt: kind === 'reuse' ? new Date() : null }));
    if (kind === 'user') models.User.findByPk.mockResolvedValue(user({ status: 'suspended' }));
    const result = await post('/refresh').set('Cookie', jar).set('x-csrf-token', response.body.csrfToken);
    expect(result.status).toBe(401);
    expect(result.headers['set-cookie'].join('\n')).toMatch(/seguria_rt=;/);
    if (revocation) expect(current.update).toHaveBeenCalledWith(expect.objectContaining(revocation), { transaction });
  });

  test('PostgreSQL no disponible durante la rotación → 503 sin borrar cookies', async () => {
    const { response, jar } = await loginOk();
    models.RefreshToken.findOne.mockResolvedValueOnce(tokenRecord());
    models.sequelize.transaction.mockRejectedValue(dbDown());
    const result = await post('/refresh').set('Cookie', jar).set('x-csrf-token', response.body.csrfToken);
    expect(result.status).toBe(503);
    expect(result.headers['set-cookie']).toBeUndefined();
  });

  test('GET /csrf: 200 con sesión vigente, 401 con token rotado o usuario no autorizado', async () => {
    const { jar } = await loginOk();
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord());
    expect((await request(app).get('/api/auth/csrf').set('Cookie', jar)).status).toBe(200);
    models.User.findByPk.mockResolvedValue(user({ status: 'locked' }));
    expect((await request(app).get('/api/auth/csrf').set('Cookie', jar)).status).toBe(401);
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord({ rotatedAt: new Date() }));
    expect((await request(app).get('/api/auth/csrf').set('Cookie', jar)).status).toBe(401);
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord({ session: null }));
    expect((await request(app).get('/api/auth/csrf').set('Cookie', jar)).status).toBe(401);
  });

  test('logout: sesión expirada no exige CSRF; fallo de base → 503 sin éxito falso', async () => {
    const { response, jar } = await loginOk();
    models.RefreshToken.findOne.mockResolvedValue(tokenRecord({ session: session({ absoluteExpiresAt: later(-1) }) }));
    expect((await post('/logout').set('Cookie', jar)).status).toBe(204);
    expect(models.AuthSession.update).not.toHaveBeenCalled();

    models.RefreshToken.findOne.mockResolvedValue(tokenRecord());
    models.AuthSession.update.mockRejectedValue(dbDown());
    const failed = await post('/logout').set('Cookie', jar).set('x-csrf-token', response.body.csrfToken);
    expect(failed.status).toBe(503);
    expect(failed.headers['set-cookie']).toBeUndefined();
  });
});

describe('/me', () => {
  test('usuario borrado tras emitir el token → 401', async () => {
    const token = createAccessToken({ userId, sessionId, role: 'insured' });
    models.AuthSession.findByPk.mockResolvedValue({
      ...session(),
      lastUsedAt: new Date(),
      user: { id: userId, role: 'insured', status: 'active', emailVerifiedAt: new Date() },
    });
    models.User.findByPk.mockResolvedValue(null);
    const response = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(401);
  });
});

describe('recuperación', () => {
  test('forgot-password valida la entrada y envía el correo solo si hay emisión', async () => {
    expect((await post('/forgot-password').send({ email: 'no-es-correo' })).status).toBe(400);
    models.User.findOne.mockResolvedValue(user());
    models.PasswordResetToken.findOne.mockResolvedValue(null);
    models.PasswordResetToken.count.mockResolvedValue(0);
    const response = await post('/forgot-password').send({ email: 'Persona@example.test' });
    expect(response.status).toBe(202);
    expect(notifications.sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'persona@example.test', token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) }),
    );
  });

  test('forgot-password no emite con cooldown, máximo diario o cuenta no elegible', async () => {
    models.User.findOne.mockResolvedValue(user());
    models.PasswordResetToken.findOne.mockResolvedValue({ createdAt: new Date() });
    expect(await passwordReset.requestPasswordReset('persona@example.test')).toBeNull();
    models.PasswordResetToken.findOne.mockResolvedValue(null);
    models.PasswordResetToken.count.mockResolvedValue(5);
    expect(await passwordReset.requestPasswordReset('persona@example.test')).toBeNull();
    models.User.findOne.mockResolvedValue(user({ status: 'suspended' }));
    expect(await passwordReset.requestPasswordReset('persona@example.test')).toBeNull();
  });

  test('reset-password: token usado o concurrente → 400; éxito revoca sesiones', async () => {
    const token = generateOpaqueToken();
    const usable = { id: 'r1', userId, expiresAt: later(60_000), usedAt: null, invalidatedAt: null, update: jest.fn() };
    models.PasswordResetToken.findOne
      .mockResolvedValueOnce(usable)
      .mockResolvedValueOnce({ ...usable, usedAt: new Date() });
    models.User.findByPk.mockResolvedValue(user());
    const raced = await post('/reset-password').send({ token, password: 'nueva frase sintética de prueba' });
    expect(raced.status).toBe(400);
    expect(raced.body.error).toBe('INVALID_RESET_TOKEN');

    models.PasswordResetToken.findOne.mockResolvedValue(usable);
    const ok = await post('/reset-password').send({ token, password: 'nueva frase sintética de prueba' });
    expect(ok.status).toBe(200);
    expect(models.AuthSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ revokedReason: 'password_reset' }),
      expect.objectContaining({ where: { userId, revokedAt: null } }),
    );
  }, 15_000);

  test('reset-password con campos adicionales → 400 VALIDATION_ERROR', async () => {
    const response = await post('/reset-password').send({ token: generateOpaqueToken(), password: 'x', extra: 1 });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('VALIDATION_ERROR');
  });

  test('isCapturedPasswordResetUsable solo acepta el token vigente del destinatario', async () => {
    const token = generateOpaqueToken();
    expect(await passwordReset.isCapturedPasswordResetUsable('persona@example.test', 'malo')).toBe(false);
    models.User.findOne.mockResolvedValue(null);
    expect(await passwordReset.isCapturedPasswordResetUsable('persona@example.test', token)).toBe(false);
    models.User.findOne.mockResolvedValue(user());
    models.PasswordResetToken.findOne.mockResolvedValue({
      expiresAt: later(60_000),
      usedAt: null,
      invalidatedAt: null,
    });
    expect(await passwordReset.isCapturedPasswordResetUsable('persona@example.test', token)).toBe(true);
  });
});
