// Cupo de refresh, CSRF y logout (R117, R131, R141). Detrás de un proxy todos los visitantes comparten IP, así que:
//  - sin cookie de sesión NUNCA se limita (no toca la base: siempre responde 401, y el acceso inicial debe llegar al login);
//  - con una sesión reconocible el cupo es de esa sesión;
//  - con una cookie que no corresponde a ninguna sesión (vieja o inventada) el cupo es de la IP;
//  - un techo por IP acota solo a quien trae cookie.
// Router aislado: sin el límite global de la aplicación, que saltaría antes que estos cupos.
const express = require('express');
const request = require('supertest');

jest.mock('../../src/modules/identity-access/auth.service', () => ({
  findCookieSession: jest.fn(),
  resolveCsrfSession: jest.fn(),
}));

const auth = require('../../src/modules/identity-access/auth.service');
const cookies = require('../../src/modules/identity-access/auth-cookies');
const { generateOpaqueToken } = require('../../src/modules/identity-access/opaque-token');
const { resetAuthRateLimits, sessionRouter } = require('../../src/modules/identity-access/auth.routes');

const SESSION_LIMIT = 120;
const CEILING = 3000;

const app = express();
app.use('/api/auth', sessionRouter);
// El controlador responde con error (no hay sesión real): aquí solo importa si el límite deja pasar.
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => res.status(error.status ?? 500).json({ error: error.code }));

const withCookie = () => `${cookies.REFRESH_COOKIE}=${generateOpaqueToken()}`;
const csrf = (cookie) => {
  const call = request(app).get('/api/auth/csrf');
  return cookie ? call.set('Cookie', cookie) : call;
};

jest.setTimeout(60_000);

beforeEach(async () => {
  await resetAuthRateLimits();
  jest.clearAllMocks();
  auth.resolveCsrfSession.mockRejectedValue(Object.assign(new Error('sin sesión'), { status: 401 }));
});

test('sin cookie nunca se limita, no consulta la base y llega siempre el 401 del login', async () => {
  auth.findCookieSession.mockResolvedValue(null);
  for (let i = 0; i < SESSION_LIMIT * 3; i += 1) expect((await csrf()).status).toBe(401);
  expect(auth.findCookieSession).not.toHaveBeenCalled();
});

test('una cookie de formato inválido tampoco cuenta: no hay sesión que consultar', async () => {
  for (let i = 0; i < SESSION_LIMIT + 5; i += 1)
    expect((await csrf(`${cookies.REFRESH_COOKIE}=basura`)).status).toBe(401);
  expect(auth.findCookieSession).not.toHaveBeenCalled();
});

test('quien navega sin cookie no le quita el cupo a quien sí tiene sesión', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-demo' } });
  for (let i = 0; i < 500; i += 1) await csrf();
  expect((await csrf(withCookie())).status).toBe(401);
});

test('cada sesión reconocible tiene su propio cupo de 120', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-a' } });
  for (let i = 0; i < SESSION_LIMIT; i += 1) expect((await csrf(withCookie())).status).toBe(401);
  const limited = await csrf(withCookie());
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('CSRF_RATE_LIMITED');
  // Otra sesión del mismo proxy sigue funcionando.
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-b' } });
  expect((await csrf(withCookie())).status).toBe(401);
});

test('una cookie que no corresponde a ninguna sesión cuenta por IP con 120', async () => {
  auth.findCookieSession.mockResolvedValue(null);
  for (let i = 0; i < SESSION_LIMIT; i += 1) expect((await csrf(withCookie())).status).toBe(401);
  expect((await csrf(withCookie())).body.error).toBe('CSRF_RATE_LIMITED');
  // Una sesión reconocible no se ve afectada por el cupo de las cookies desconocidas.
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-c' } });
  expect((await csrf(withCookie())).status).toBe(401);
});

test('el techo por IP corta aunque cada solicitud llegue con una sesión distinta', async () => {
  let next = 0;
  auth.findCookieSession.mockImplementation(async () => ({ session: { id: `sesion-${(next += 1)}` } }));
  for (let i = 0; i < CEILING; i += 1) expect((await csrf(withCookie())).status).toBe(401);
  const limited = await csrf(withCookie());
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('SESSION_IP_RATE_LIMITED');
  // El techo no afecta a quien no trae cookie.
  expect((await csrf()).status).toBe(401);
});

test('cada solicitud consulta la sesión una sola vez en los limitadores', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-d' } });
  await csrf(withCookie());
  // El controlador (csrf) no llama a findCookieSession en este router simulado: solo los limitadores.
  expect(auth.findCookieSession).toHaveBeenCalledTimes(1);
});
