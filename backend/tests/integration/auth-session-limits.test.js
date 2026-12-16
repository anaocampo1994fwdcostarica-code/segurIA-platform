// Cupo por sesión de refresh, CSRF y logout contra seguria_test (R117, R131).
// Archivo propio: el límite global por IP no se reinicia entre pruebas de un mismo archivo.
// Se envían más de 100 solicitudes desde una misma IP: el límite global no debe cortar antes que el de sesión.
process.env.RATE_LIMIT_MAX = '10000';
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const { sequelize, User } = require('../../src/database/models');
const { SESSION_LIMITS, resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

jest.setTimeout(120_000);

const EMAIL = 'cupo@auth-limits.example.test';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PASSWORD = 'frase sintética de acceso 2026';

async function clear() {
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.eq]: EMAIL } }, transaction });
    const ids = users.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await User.destroy({ where: { id: ids }, transaction });
  });
}

beforeAll(async () => {
  await clear();
  await resetAuthRateLimits();
  await User.create({
    fullName: 'Persona Sintética Cupo',
    email: EMAIL,
    passwordHash: await hashPassword(PASSWORD),
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
  });
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

async function sessionCookie() {
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: EMAIL, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.headers['set-cookie'].map((line) => line.split(';')[0]).join('; ');
}

test('una sesión agota su cupo sin afectar a otra que comparte la IP', async () => {
  const first = await sessionCookie();
  const second = await sessionCookie();
  const csrf = (cookie) => request(app).get('/api/auth/csrf').set('Cookie', cookie);
  for (let i = 0; i < SESSION_LIMITS.session; i += 1) expect((await csrf(first)).status).toBe(200);
  const limited = await csrf(first);
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('CSRF_RATE_LIMITED');
  expect((await csrf(second)).status).toBe(200);
});
