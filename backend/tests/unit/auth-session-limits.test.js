// Cupo de refresh, CSRF y logout (R117, R131, R141). Detrás de un proxy todos los visitantes comparten IP, así que:
//  - sin cookie de sesión NUNCA se limita (no toca la base: siempre responde 401, y el acceso inicial debe llegar al login);
//  - con una sesión reconocible el cupo es de esa sesión;
//  - con una cookie que no corresponde a ninguna sesión (vieja o inventada) el cupo es de la IP;
//  - un techo por IP acota solo a quien trae cookie.
// Los cupos de producción (120, 120 y 3000) se comprueban como constantes; la lógica se prueba con cupos pequeños
// para no enviar miles de solicitudes (con cobertura excedían el tiempo máximo de la prueba).
const express = require('express');
const cookieParser = require('cookie-parser');
const request = require('supertest');

jest.mock('../../src/modules/identity-access/auth.service', () => ({
  findCookieSession: jest.fn(),
  resolveCsrfSession: jest.fn(),
}));

const auth = require('../../src/modules/identity-access/auth.service');
const cookies = require('../../src/modules/identity-access/auth-cookies');
const { generateOpaqueToken } = require('../../src/modules/identity-access/opaque-token');
const {
  SESSION_LIMITS,
  buildSessionLimiters,
  resetAuthRateLimits,
  sessionRouter,
} = require('../../src/modules/identity-access/auth.routes');

const SMALL = { session: 3, unrecognizedCookie: 3, ceiling: 8 };

// Router real: el controlador responde con error (no hay sesión real); aquí solo importa si el límite deja pasar.
const real = express();
real.use('/api/auth', sessionRouter);
// eslint-disable-next-line no-unused-vars
real.use((error, req, res, next) => res.status(error.status ?? 500).json({ error: error.code }));

// Router mínimo con los mismos limitadores y cupos pequeños.
const small = express();
small.use(cookieParser());
small.get('/csrf', ...buildSessionLimiters(SMALL)('CSRF_RATE_LIMITED'), (req, res) =>
  res.status(401).json({ error: 'UNAUTHENTICATED' }),
);

const withCookie = () => `${cookies.REFRESH_COOKIE}=${generateOpaqueToken()}`;
const call = (app, path, cookie) => {
  const pending = request(app).get(path);
  return cookie ? pending.set('Cookie', cookie) : pending;
};
const csrf = (cookie) => call(real, '/api/auth/csrf', cookie);
const mini = (cookie) => call(small, '/csrf', cookie);

beforeEach(async () => {
  await resetAuthRateLimits();
  jest.clearAllMocks();
  auth.resolveCsrfSession.mockRejectedValue(Object.assign(new Error('sin sesión'), { status: 401 }));
});

test('los cupos de producción son 120 por sesión, 120 por IP para cookies desconocidas y 3000 de techo', () => {
  expect(SESSION_LIMITS).toEqual({ session: 120, unrecognizedCookie: 120, ceiling: 3000 });
});

test('sin cookie nunca se limita, no consulta la base y llega siempre el 401 del login', async () => {
  auth.findCookieSession.mockResolvedValue(null);
  for (let i = 0; i < SESSION_LIMITS.session + 30; i += 1) expect((await csrf()).status).toBe(401);
  expect(auth.findCookieSession).not.toHaveBeenCalled();
});

test('una cookie de formato inválido tampoco cuenta: no hay sesión que consultar', async () => {
  for (let i = 0; i < SESSION_LIMITS.session + 5; i += 1)
    expect((await csrf(`${cookies.REFRESH_COOKIE}=basura`)).status).toBe(401);
  expect(auth.findCookieSession).not.toHaveBeenCalled();
});

test('quien navega sin cookie no le quita el cupo a quien sí tiene sesión', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-demo' } });
  for (let i = 0; i < 50; i += 1) await mini();
  for (let i = 0; i < SMALL.session; i += 1) expect((await mini(withCookie())).status).toBe(401);
});

test('cada sesión reconocible tiene su propio cupo', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-a' } });
  for (let i = 0; i < SMALL.session; i += 1) expect((await mini(withCookie())).status).toBe(401);
  const limited = await mini(withCookie());
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('CSRF_RATE_LIMITED');
  // Otra sesión del mismo proxy sigue funcionando.
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-b' } });
  expect((await mini(withCookie())).status).toBe(401);
});

test('una cookie que no corresponde a ninguna sesión cuenta por IP', async () => {
  auth.findCookieSession.mockResolvedValue(null);
  for (let i = 0; i < SMALL.unrecognizedCookie; i += 1) expect((await mini(withCookie())).status).toBe(401);
  expect((await mini(withCookie())).body.error).toBe('CSRF_RATE_LIMITED');
  // Una sesión reconocible no se ve afectada por el cupo de las cookies desconocidas.
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-c' } });
  expect((await mini(withCookie())).status).toBe(401);
});

test('el techo por IP corta aunque cada solicitud llegue con una sesión distinta, y no afecta a quien no trae cookie', async () => {
  let next = 0;
  auth.findCookieSession.mockImplementation(async () => ({ session: { id: `sesion-${(next += 1)}` } }));
  for (let i = 0; i < SMALL.ceiling; i += 1) expect((await mini(withCookie())).status).toBe(401);
  const limited = await mini(withCookie());
  expect(limited.status).toBe(429);
  expect(limited.body.error).toBe('SESSION_IP_RATE_LIMITED');
  expect((await mini()).status).toBe(401);
});

test('cada solicitud consulta la sesión una sola vez en los limitadores', async () => {
  auth.findCookieSession.mockResolvedValue({ session: { id: 'sesion-d' } });
  await mini(withCookie());
  expect(auth.findCookieSession).toHaveBeenCalledTimes(1);
});
