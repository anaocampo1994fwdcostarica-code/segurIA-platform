// Cupo de refresh, CSRF y logout (R117, R131): por sesión, por IP sin sesión y con techo por IP.
// Router aislado: sin el límite global de la aplicación, que saltaría antes que el techo.
const express = require('express');
const request = require('supertest');

jest.mock('../../src/modules/identity-access/auth.service', () => ({
  findCookieSession: jest.fn(),
  resolveCsrfSession: jest.fn(),
}));

const auth = require('../../src/modules/identity-access/auth.service');
const { resetAuthRateLimits, sessionRouter } = require('../../src/modules/identity-access/auth.routes');

const app = express();
app.use('/api/auth', sessionRouter);
// El controlador responde con error (no hay sesión real): aquí solo importa si el límite deja pasar.
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => res.status(error.status ?? 500).json({ error: error.code }));

const csrf = () => request(app).get('/api/auth/csrf');

beforeEach(async () => {
  await resetAuthRateLimits();
  auth.resolveCsrfSession.mockRejectedValue(Object.assign(new Error('sin sesión'), { status: 401 }));
});

test('cada sesión tiene su propio cupo de 30', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-a' } });
  for (let i = 0; i < 30; i += 1) expect((await csrf()).status).toBe(401);
  expect((await csrf()).body.error).toBe('CSRF_RATE_LIMITED');
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-b' } });
  expect((await csrf()).status).toBe(401);
});

test('el techo por IP corta aunque cada solicitud llegue con una sesión distinta', async () => {
  let next = 0;
  auth.findCookieSession.mockImplementation(async () => ({ session: { id: `sesion-${(next += 1)}` } }));
  for (let i = 0; i < 600; i += 1) expect((await csrf()).status).toBe(401);
  const limited = await csrf();
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('SESSION_IP_RATE_LIMITED');
});

test('sin sesión reconocible el cupo de 30 es de la IP', async () => {
  auth.findCookieSession.mockResolvedValue(null);
  for (let i = 0; i < 30; i += 1) expect((await csrf()).status).toBe(401);
  expect((await csrf()).body.error).toBe('CSRF_RATE_LIMITED');
});
