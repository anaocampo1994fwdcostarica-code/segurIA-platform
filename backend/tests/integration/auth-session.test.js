// Login, refresh, CSRF, logout y /me contra seguria_test (tarea 1.5 bloque B).
// Solo datos sintéticos (@auth-session.example.test); limpieza mediante withTestDatabase.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const { sequelize, AuthSession, RefreshToken, User } = require('../../src/database/models');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { releaseTestAdmins } = require('../support/test-admin');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

// bcrypt con factor 12 (~250 ms por comparación): algunos casos superan los 5 s por defecto.
jest.setTimeout(30_000);

const DOMAIN = '@auth-session.example.test';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PASSWORD = 'frase sintética de acceso 2026';
let passwordHash;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = users.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await User.destroy({ where: { id: ids }, transaction });
  });
}

function createUser(local, overrides = {}) {
  return User.create({
    fullName: 'Persona Sintética Sesión',
    email: `${local}${DOMAIN}`,
    passwordHash,
    role: 'insured',
    status: 'active',
    emailVerifiedAt: new Date(),
    ...overrides,
  });
}

// Extrae "nombre=valor" de Set-Cookie para reenviarlas como haría el navegador.
function cookiesFrom(response) {
  const jar = {};
  for (const line of response.headers['set-cookie'] ?? []) {
    const [pair] = line.split(';');
    const index = pair.indexOf('=');
    jar[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return jar;
}
const cookieHeader = (jar) =>
  Object.entries(jar)
    .filter(([, value]) => value !== '')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');

const login = (email, password = PASSWORD) =>
  request(app).post('/api/auth/login').set('Origin', ORIGIN).send({ email, password });

async function loggedIn(local) {
  const response = await login(`${local}${DOMAIN}`);
  expect(response.status).toBe(200);
  return { body: response.body, jar: cookiesFrom(response) };
}

const refresh = ({ jar, csrf, origin = ORIGIN }) => {
  const call = request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(jar));
  if (origin) call.set('Origin', origin);
  if (csrf) call.set('x-csrf-token', csrf);
  return call;
};
const logout = ({ jar, csrf }) => {
  const call = request(app).post('/api/auth/logout').set('Origin', ORIGIN).set('Cookie', cookieHeader(jar));
  if (csrf) call.set('x-csrf-token', csrf);
  return call;
};
const me = (accessToken) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);
const currentTokens = (sessionId) => RefreshToken.count({ where: { sessionId, rotatedAt: null } });

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});
beforeEach(async () => {
  await clear();
  await resetAuthRateLimits();
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('POST /api/auth/login', () => {
  test('crea sesión y refresh token (solo hash) y responde sin datos internos', async () => {
    const user = await createUser('valida');
    const response = await login(`  VALIDA${DOMAIN.toUpperCase()} `);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.body).sort()).toEqual(['accessToken', 'csrfToken', 'expiresIn', 'user']);
    expect(response.body.expiresIn).toBe(900);
    expect(response.body.user).toEqual({ id: user.id, fullName: user.fullName, role: 'insured' });

    const setCookie = response.headers['set-cookie'].join('\n');
    expect(setCookie).toMatch(
      /seguria_rt=[A-Za-z0-9_-]{43}; Max-Age=\d+; Path=\/api\/auth; Expires=[^;]+; HttpOnly; SameSite=Strict/,
    );
    expect(setCookie).toMatch(/seguria_csrf=[^;]+; Max-Age=\d+; Path=\/api\/auth;.*HttpOnly; SameSite=Strict/);
    expect(setCookie).not.toMatch(/Domain=/i);
    const maxAge = Number(/seguria_rt=[^;]+; Max-Age=(\d+)/.exec(setCookie)[1]);
    expect(maxAge).toBeGreaterThan(7 * 24 * 3600 - 60);
    expect(maxAge).toBeLessThanOrEqual(7 * 24 * 3600);

    const refreshToken = cookiesFrom(response).seguria_rt;
    expect(JSON.stringify(response.body)).not.toContain(refreshToken);
    const sessions = await AuthSession.findAll({ where: { userId: user.id } });
    expect(sessions).toHaveLength(1);
    const tokens = await RefreshToken.findAll({ where: { sessionId: sessions[0].id } });
    expect(tokens).toHaveLength(1);
    expect(tokens[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens[0].tokenHash).not.toBe(refreshToken);
  });

  test('responde el mismo 401 genérico en cada caso no autorizado y no crea sesiones', async () => {
    await createUser('incorrecta');
    await createUser('sinverificar', { status: 'pending_email_verification', emailVerifiedAt: null });
    await createUser('suspendida', { status: 'suspended' });
    await createUser('bloqueada', { status: 'locked' });
    await createUser('eliminacion', { status: 'pending_deletion' });
    const cases = [
      login(`inexistente${DOMAIN}`),
      login(`incorrecta${DOMAIN}`, 'otra frase sintética distinta'),
      login(`sinverificar${DOMAIN}`),
      login(`suspendida${DOMAIN}`),
      login(`bloqueada${DOMAIN}`),
      login(`eliminacion${DOMAIN}`),
    ];
    for (const response of await Promise.all(cases)) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: 'INVALID_CREDENTIALS', message: 'Correo o contraseña incorrectos' });
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.headers['cache-control']).toBe('no-store');
    }
    expect(await AuthSession.count()).toBe(0);
  });

  test('rechaza campos adicionales, formularios y orígenes no autorizados', async () => {
    await createUser('extra');
    const extra = await request(app)
      .post('/api/auth/login')
      .send({ email: `extra${DOMAIN}`, password: PASSWORD, role: 'platform_admin' });
    expect(extra.status).toBe(400);
    expect(JSON.stringify(extra.body)).not.toContain(PASSWORD);
    const form = await request(app)
      .post('/api/auth/login')
      .type('form')
      .send({ email: `extra${DOMAIN}`, password: PASSWORD });
    expect(form.status).toBe(415);
    for (const origin of ['https://evil.example', 'null']) {
      const response = await request(app)
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ email: `extra${DOMAIN}`, password: PASSWORD });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('ORIGIN_NOT_ALLOWED');
    }
    const crossSite = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: `extra${DOMAIN}`, password: PASSWORD });
    expect(crossSite.status).toBe(403);
    expect(await AuthSession.count()).toBe(0);
  });

  test('los inicios correctos no gastan el cupo de fallos, pero sí el total de 30 por IP', async () => {
    await createUser('demo-total');
    for (let i = 0; i < 30; i += 1) expect((await login(`demo-total${DOMAIN}`)).status).toBe(200);
    const limited = await login(`demo-total${DOMAIN}`);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('LOGIN_RATE_LIMITED');
    // La ventana expira sola: reiniciar los contadores equivale a ese vencimiento.
    await resetAuthRateLimits();
    expect((await login(`demo-total${DOMAIN}`)).status).toBe(200);
  });

  test('limita 5 intentos fallidos por cuenta y 10 fallidos por IP', async () => {
    await createUser('limite');
    for (let i = 0; i < 5; i += 1) expect((await login(`limite${DOMAIN}`, 'frase sintética errónea')).status).toBe(401);
    const limited = await login(`limite${DOMAIN}`);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('LOGIN_RATE_LIMITED');
    // Otra cuenta desde la misma IP aún puede intentar hasta agotar el límite por IP.
    for (let i = 0; i < 4; i += 1) expect((await login(`otra-${i}${DOMAIN}`)).status).toBe(401);
    expect((await login(`otra-final${DOMAIN}`)).status).toBe(429);
  });
});

describe('POST /api/auth/refresh', () => {
  test('rota el token, conserva el anterior y no prolonga la inactividad ni la caducidad absoluta', async () => {
    await createUser('rotacion');
    const { body, jar } = await loggedIn('rotacion');
    const [session] = await AuthSession.findAll();
    const response = await refresh({ jar, csrf: body.csrfToken });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.csrfToken).toBe(body.csrfToken);
    const next = cookiesFrom(response);
    expect(next.seguria_rt).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(next.seguria_rt).not.toBe(jar.seguria_rt);

    const tokens = await RefreshToken.findAll({ where: { sessionId: session.id }, order: [['createdAt', 'ASC']] });
    expect(tokens).toHaveLength(2);
    const rotated = tokens.find((row) => row.rotatedAt);
    const current = tokens.find((row) => !row.rotatedAt);
    expect(rotated.replacedById).toBe(current.id);
    const after = await AuthSession.findByPk(session.id);
    expect(after.idleExpiresAt).toEqual(session.idleExpiresAt);
    expect(after.lastUsedAt).toEqual(session.lastUsedAt);
    expect(after.absoluteExpiresAt).toEqual(session.absoluteExpiresAt);
    expect((await me(response.body.accessToken)).status).toBe(200);
  });

  test('reutilizar un token rotado revoca la familia y la revocación persiste tras el 401', async () => {
    await createUser('reuso');
    const { body, jar } = await loggedIn('reuso');
    const rotated = await refresh({ jar, csrf: body.csrfToken });
    expect(rotated.status).toBe(200);
    const reuse = await refresh({ jar, csrf: body.csrfToken });
    expect(reuse.status).toBe(401);
    expect(reuse.headers['set-cookie'].join('\n')).toMatch(/seguria_rt=;/);
    const [session] = await AuthSession.findAll();
    expect(session.revokedReason).toBe('reuse');
    // El token sucesor legítimo también deja de servir: toda la familia está revocada.
    expect((await refresh({ jar: cookiesFrom(rotated), csrf: body.csrfToken })).status).toBe(401);
    expect((await me(rotated.body.accessToken)).status).toBe(401);
  });

  test('dos renovaciones simultáneas: nunca quedan dos tokens vigentes', async () => {
    await createUser('concurrente');
    const { body, jar } = await loggedIn('concurrente');
    const [session] = await AuthSession.findAll();
    const results = await Promise.all([refresh({ jar, csrf: body.csrfToken }), refresh({ jar, csrf: body.csrfToken })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(await currentTokens(session.id)).toBeLessThanOrEqual(1);
    // Política estricta: la segunda presentación es reutilización y revoca la sesión.
    expect((await AuthSession.findByPk(session.id)).revokedReason).toBe('reuse');
  });

  test('CSRF ausente, incorrecto o de otra sesión → 403 sin rotar', async () => {
    await createUser('csrf-a');
    await createUser('csrf-b');
    const a = await loggedIn('csrf-a');
    const b = await loggedIn('csrf-b');
    const sessionA = (
      await AuthSession.findOne({ include: [{ model: User, as: 'user', where: { email: `csrf-a${DOMAIN}` } }] })
    ).id;
    const attempts = [
      refresh({ jar: a.jar }),
      refresh({ jar: a.jar, csrf: 'x'.repeat(64) }),
      // Token y cookie CSRF válidos de B con la cookie de refresh de A.
      refresh({ jar: { ...a.jar, seguria_csrf: b.jar.seguria_csrf }, csrf: b.body.csrfToken }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('CSRF_INVALID');
    }
    expect(await RefreshToken.count({ where: { sessionId: sessionA } })).toBe(1);
  });

  test('Origin ausente o no autorizado → 403', async () => {
    await createUser('origen');
    const { body, jar } = await loggedIn('origen');
    expect((await refresh({ jar, csrf: body.csrfToken, origin: null })).status).toBe(403);
    expect((await refresh({ jar, csrf: body.csrfToken, origin: 'https://evil.example' })).status).toBe(403);
  });

  test('sin cookie, sesión revocada, expirada por inactividad o por caducidad absoluta → 401', async () => {
    await createUser('expira');
    expect((await refresh({ jar: {}, csrf: 'x' })).status).toBe(401);

    const idle = await loggedIn('expira');
    const [session] = await AuthSession.findAll();
    const past = new Date(Date.now() - 1000);
    await sequelize.query(
      'UPDATE auth_sessions SET created_at = :created, last_used_at = :created, idle_expires_at = :past WHERE id = :id',
      { replacements: { created: new Date(Date.now() - 60 * 60 * 1000), past, id: session.id } },
    );
    const response = await refresh({ jar: idle.jar, csrf: idle.body.csrfToken });
    expect(response.status).toBe(401);
    expect((await AuthSession.findByPk(session.id)).revokedReason).toBe('expired');

    const absolute = await loggedIn('expira');
    const second = await AuthSession.findOne({ where: { revokedAt: null } });
    await sequelize.query(
      `UPDATE auth_sessions SET created_at = now() - interval '8 days', last_used_at = now() - interval '8 days',
         idle_expires_at = now() - interval '1 second', absolute_expires_at = now() - interval '1 second' WHERE id = :id`,
      { replacements: { id: second.id } },
    );
    expect((await refresh({ jar: absolute.jar, csrf: absolute.body.csrfToken })).status).toBe(401);

    const revoked = await loggedIn('expira');
    await AuthSession.update({ revokedAt: new Date(), revokedReason: 'admin' }, { where: { revokedAt: null } });
    expect((await refresh({ jar: revoked.jar, csrf: revoked.body.csrfToken })).status).toBe(401);
  });
});

describe('GET /api/auth/csrf', () => {
  test('recupera el token de la sesión sin renovar ni registrar actividad', async () => {
    await createUser('recarga');
    const { body, jar } = await loggedIn('recarga');
    const [before] = await AuthSession.findAll();
    // Otra pestaña sin cookie CSRF: recibe un token nuevo y el anterior sigue siendo válido.
    const otherTab = await request(app).get('/api/auth/csrf').set('Cookie', `seguria_rt=${jar.seguria_rt}`);
    expect(otherTab.status).toBe(200);
    expect(otherTab.headers['cache-control']).toBe('no-store');
    expect(Object.keys(otherTab.body)).toEqual(['csrfToken']);
    const sameTab = await request(app).get('/api/auth/csrf').set('Cookie', cookieHeader(jar));
    expect(sameTab.body.csrfToken).toBe(body.csrfToken);
    const [after] = await AuthSession.findAll();
    expect(after.idleExpiresAt).toEqual(before.idleExpiresAt);
    expect(await RefreshToken.count()).toBe(1);
    expect((await refresh({ jar, csrf: body.csrfToken })).status).toBe(200);
  });

  test('sin sesión válida → 401', async () => {
    expect((await request(app).get('/api/auth/csrf')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/auth/csrf')
          .set('Cookie', `seguria_rt=${'a'.repeat(43)}`)
      ).status,
    ).toBe(401);
  });
});

describe('logout y /me', () => {
  test('/me devuelve la identidad actual de la base de datos, sin datos internos', async () => {
    const user = await createUser('identidad');
    const { body } = await loggedIn('identidad');
    await user.update({ fullName: 'Nombre Actualizado Sintético' });
    const response = await me(body.accessToken);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      user: {
        id: user.id,
        fullName: 'Nombre Actualizado Sintético',
        email: `identidad${DOMAIN}`,
        role: 'insured',
        status: 'active',
        // Tarea 1.6: solo el gestor tiene organización.
        organization: null,
      },
    });
    expect((await me('no-es-un-jwt')).status).toBe(401);
    await user.update({ status: 'suspended' });
    expect((await me(body.accessToken)).status).toBe(401);
  });

  test('logout revoca la sesión, invalida access tokens previos y es idempotente', async () => {
    await createUser('salida');
    const { body, jar } = await loggedIn('salida');
    const forged = await logout({ jar, csrf: 'x'.repeat(64) });
    expect(forged.status).toBe(403);
    expect(forged.headers['set-cookie']).toBeUndefined();
    expect((await AuthSession.findOne()).revokedAt).toBeNull();

    const response = await logout({ jar, csrf: body.csrfToken });
    expect(response.status).toBe(204);
    expect(response.headers['set-cookie'].join('\n')).toMatch(
      /seguria_rt=; Path=\/api\/auth; Expires=Thu, 01 Jan 1970/,
    );
    expect((await AuthSession.findOne()).revokedReason).toBe('logout');
    expect((await me(body.accessToken)).status).toBe(401);
    expect((await refresh({ jar, csrf: body.csrfToken })).status).toBe(401);

    // Sesión ya revocada, cookie ausente o inválida: 204 sin CSRF.
    expect((await logout({ jar })).status).toBe(204);
    expect((await logout({ jar: {} })).status).toBe(204);
    expect((await logout({ jar: { seguria_rt: 'no-valida' } })).status).toBe(204);
    const noOrigin = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(jar));
    expect(noOrigin.status).toBe(403);
  });
});
