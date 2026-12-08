jest.mock('../../src/database/models', () => ({
  AuthSession: { findByPk: jest.fn(), update: jest.fn() },
  User: {},
}));

const express = require('express');
const request = require('supertest');
const { ConnectionError, ConnectionRefusedError, TimeoutError } = require('sequelize');
const { AuthSession } = require('../../src/database/models');
const requireAuth = require('../../src/middlewares/require-auth');
const errorHandler = require('../../src/middlewares/error-handler');
const { createAccessToken } = require('../../src/modules/identity-access/access-token.service');
const {
  ACTIVITY_TOUCH_INTERVAL_MS,
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
  nextIdleExpiry,
  resolveAccessSession,
  sessionExpiry,
} = require('../../src/modules/identity-access/auth-session.service');

const userId = '00000000-0000-4000-8000-0000000000a1';
const sessionId = '00000000-0000-4000-8000-0000000000b1';
const NOW = new Date('2026-12-04T12:00:00.000Z');
const minutes = (n) => new Date(NOW.getTime() + n * 60 * 1000);

function session(overrides = {}, user = {}) {
  return {
    id: sessionId,
    userId,
    lastUsedAt: minutes(-5),
    idleExpiresAt: minutes(25),
    absoluteExpiresAt: minutes(60 * 24),
    revokedAt: null,
    user: { id: userId, role: 'insured', status: 'active', emailVerifiedAt: minutes(-60 * 24), ...user },
    ...overrides,
  };
}

function app() {
  const server = express();
  server.get('/privado', requireAuth({ now: () => NOW }), (req, res) => res.json(req.auth));
  server.use(errorHandler);
  return server;
}
const bearer = (role = 'insured') => `Bearer ${createAccessToken({ userId, sessionId, role })}`;

beforeEach(() => {
  AuthSession.findByPk.mockResolvedValue(session());
  AuthSession.update.mockResolvedValue([1]);
});

describe('requireAuth', () => {
  test('acepta un token válido con sesión vigente y usa el rol de la base de datos', async () => {
    AuthSession.findByPk.mockResolvedValue(session({}, { role: 'insured' }));
    const response = await request(app()).get('/privado').set('Authorization', bearer('platform_admin')).expect(200);
    expect(response.body).toEqual({ userId, sessionId, role: 'insured', organizationId: null });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test.each([
    ['sin cabecera', undefined],
    ['esquema distinto de Bearer', 'Basic dXN1YXJpbzpjbGF2ZQ=='],
    ['Bearer vacío', 'Bearer '],
    ['token malformado', 'Bearer no-es-un-jwt'],
  ])('rechaza %s', async (_, header) => {
    const call = request(app()).get('/privado');
    if (header !== undefined) call.set('Authorization', header);
    const response = await call.expect(401);
    expect(response.body).toEqual({ error: 'UNAUTHENTICATED', message: 'Autenticación requerida' });
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(AuthSession.findByPk).not.toHaveBeenCalled();
  });

  test.each([
    ['sesión inexistente', null],
    ['sesión de otro usuario', session({ userId: '00000000-0000-4000-8000-0000000000a2' })],
    ['usuario asociado distinto', session({}, { id: '00000000-0000-4000-8000-0000000000a2' })],
    ['usuario inexistente', session({ user: null })],
    ['sesión revocada', session({ revokedAt: minutes(-1), revokedReason: 'logout' })],
    ['usuario suspendido', session({}, { status: 'suspended' })],
    ['usuario bloqueado', session({}, { status: 'locked' })],
    ['usuario pendiente de eliminación', session({}, { status: 'pending_deletion' })],
    ['usuario pendiente de verificación', session({}, { status: 'pending_email_verification', emailVerifiedAt: null })],
    ['usuario activo sin correo verificado', session({}, { emailVerifiedAt: null })],
  ])('rechaza con el mismo 401: %s', async (_, found) => {
    AuthSession.findByPk.mockResolvedValue(found);
    const response = await request(app()).get('/privado').set('Authorization', bearer()).expect(401);
    expect(response.body).toEqual({ error: 'UNAUTHENTICATED', message: 'Autenticación requerida' });
  });

  test.each([
    ['por inactividad', session({ idleExpiresAt: NOW })],
    ['por caducidad absoluta', session({ absoluteExpiresAt: minutes(-1), idleExpiresAt: minutes(-2) })],
  ])('rechaza y revoca la sesión expirada %s', async (_, found) => {
    AuthSession.findByPk.mockResolvedValue(found);
    await request(app()).get('/privado').set('Authorization', bearer()).expect(401);
    expect(AuthSession.update).toHaveBeenCalledWith(
      { revokedAt: NOW, revokedReason: 'expired' },
      { where: { id: sessionId, revokedAt: null } },
    );
  });

  test.each([
    ['conexión', new ConnectionError(new Error('down'))],
    ['conexión rechazada', new ConnectionRefusedError(new Error('refused'))],
    ['tiempo agotado', new TimeoutError(new Error('timeout'))],
  ])('PostgreSQL no disponible (%s) responde 503, nunca 401', async (_, failure) => {
    AuthSession.findByPk.mockRejectedValue(failure);
    const response = await request(app()).get('/privado').set('Authorization', bearer()).expect(503);
    expect(response.body).toEqual({ error: 'SERVICE_UNAVAILABLE', message: 'Servicio no disponible temporalmente' });
    expect(response.headers['www-authenticate']).toBeUndefined();
  });

  test('un fallo de la base al registrar actividad también responde 503', async () => {
    AuthSession.update.mockRejectedValue(new ConnectionError(new Error('down')));
    await request(app()).get('/privado').set('Authorization', bearer()).expect(503);
  });

  test('un error inesperado se trata como 500 genérico', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    AuthSession.findByPk.mockRejectedValue(new Error('bug'));
    const response = await request(app()).get('/privado').set('Authorization', bearer()).expect(500);
    expect(JSON.stringify(response.body)).not.toContain('bug');
    consoleError.mockRestore();
  });

  test('usa la hora actual por defecto', async () => {
    const server = express();
    server.get('/privado', requireAuth(), (req, res) => res.json(req.auth));
    AuthSession.findByPk.mockResolvedValue(
      session({
        lastUsedAt: new Date(),
        idleExpiresAt: new Date(Date.now() + 60000),
        absoluteExpiresAt: new Date(Date.now() + 120000),
      }),
    );
    await request(server).get('/privado').set('Authorization', bearer()).expect(200);
  });
});

describe('política de sesión', () => {
  test('caducidad inicial: 7 días absolutos y 30 minutos de inactividad', () => {
    const { absoluteExpiresAt, idleExpiresAt } = sessionExpiry(NOW);
    expect(absoluteExpiresAt.getTime() - NOW.getTime()).toBe(SESSION_ABSOLUTE_TTL_MS);
    expect(idleExpiresAt.getTime() - NOW.getTime()).toBe(SESSION_IDLE_TTL_MS);
  });

  test('la inactividad nunca supera la caducidad absoluta', () => {
    expect(nextIdleExpiry(NOW, minutes(10))).toEqual(minutes(10));
    expect(nextIdleExpiry(NOW, minutes(60))).toEqual(minutes(30));
  });

  test('registra actividad como máximo una vez por minuto y sin extender la caducidad absoluta', async () => {
    AuthSession.findByPk.mockResolvedValue(
      session({ lastUsedAt: new Date(NOW.getTime() - ACTIVITY_TOUCH_INTERVAL_MS + 1) }),
    );
    await resolveAccessSession({ userId, sessionId }, NOW);
    expect(AuthSession.update).not.toHaveBeenCalled();

    AuthSession.findByPk.mockResolvedValue(session({ absoluteExpiresAt: minutes(10) }));
    await resolveAccessSession({ userId, sessionId }, NOW);
    const [values, options] = AuthSession.update.mock.calls[0];
    expect(values).toEqual({ lastUsedAt: NOW, idleExpiresAt: minutes(10) });
    expect(options.where).toMatchObject({ id: sessionId, revokedAt: null });
  });
});
