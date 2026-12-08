// RF-26, RF-15 y RF-14 contra seguria_test: persistencia, autorización, saneamiento y aislamiento.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const integrations = require('../../src/modules/platform-administration/integration-log.service');
const mailer = require('../../src/modules/notifications/notifications.service');
const deepseek = require('../../src/modules/insurance-intelligence/deepseek.service');
const transactional = require('../../src/modules/notifications/transactional.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@integraciones.example.test';
const PASSWORD = 'Frase sintética de integraciones 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const ACCOUNTS = [
  ['admin', 'platform_admin'],
  ['gestor', 'insurer_manager'],
  ['titular', 'insured'],
  ['otro', 'insured'],
];
const users = {};
const tokens = {};

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const rows = await models.User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = rows.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await models.Notification.destroy({ where: { userId: ids }, transaction });
    await models.User.destroy({ where: { id: ids }, transaction });
    await models.IntegrationLog.destroy({ where: {}, transaction });
  });
}

const get = (who, path) => request(app).get(path).set('Authorization', `Bearer ${tokens[who]}`);
const patch = (who, body) =>
  request(app).patch('/api/account/profile').set('Authorization', `Bearer ${tokens[who]}`).send(body);

beforeAll(async () => {
  await clear();
  await resetAuthRateLimits();
  const passwordHash = await hashPassword(PASSWORD);
  for (const [local, role] of ACCOUNTS) {
    users[local] = await createTestUser(models.User, {
      fullName: `Persona Sintética ${local}`,
      email: `${local}${DOMAIN}`,
      passwordHash,
      role,
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
    expect(response.status).toBe(200);
    tokens[local] = response.body.accessToken;
  }
});
afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

describe('RF-26 · integraciones', () => {
  test.each(['/api/admin/integrations', '/api/admin/integrations/events'])(
    '%s es exclusivo de administración',
    async (path) => {
      expect((await request(app).get(path)).status).toBe(401);
      for (const who of ['titular', 'gestor']) expect((await get(who, path)).status).toBe(403);
      expect((await get('admin', path)).status).toBe(200);
    },
  );

  test('registra correo de autenticación e IA sin destinatario, enlace, token ni contenido', async () => {
    const secret = 'T'.repeat(43);
    await mailer.sendVerificationEmail({
      to: `titular${DOMAIN}`,
      token: secret,
      expiresAt: new Date(Date.now() + 60_000),
      userId: users.titular.id,
    });
    await mailer.sendAccountDeletionNotice({ to: `titular${DOMAIN}`, deletionId: users.titular.id });
    await expect(
      deepseek.decide({ agent: 'coverage_ai', messages: [{ role: 'user', content: 'x'.repeat(400_000) }], tools: [] }),
    ).rejects.toMatchObject({ code: 'AI_INPUT_TOO_LARGE' });
    const rows = await models.IntegrationLog.findAll({ raw: true });
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service: 'resend', operation: 'verification', outcome: 'blocked' }),
        expect.objectContaining({ service: 'resend', operation: 'account_deletion', outcome: 'blocked' }),
        expect.objectContaining({
          service: 'deepseek',
          operation: 'coverage_ai',
          outcome: 'blocked',
          errorCode: 'ai_input_too_large',
          mode: 'simulated',
        }),
      ]),
    );
    expect(JSON.stringify(rows)).not.toMatch(new RegExp(`${secret}|titular@|xxxx|http`));
  });

  test('sanea códigos y un fallo al registrar no interrumpe', async () => {
    await integrations.record({
      service: 'resend',
      operation: 'notification',
      mode: 'live',
      outcome: 'failure',
      errorCode: 'Rechazado persona@example.test',
    });
    const row = await models.IntegrationLog.findOne({ where: { mode: 'live' }, raw: true });
    expect(row.errorCode).toBe('unclassified');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      integrations.record({ service: 'otro', operation: 'x', mode: 'live', outcome: 'success' }),
    ).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
  });

  test('el estado sale de la configuración y la evidencia; filtra y pagina', async () => {
    const status = await get('admin', '/api/admin/integrations');
    expect(status.headers['cache-control']).toBe('no-store');
    const byService = Object.fromEntries(status.body.integrations.map((item) => [item.service, item]));
    expect(byService.deepseek).toMatchObject({ mode: 'simulated', state: 'simulated' });
    expect(byService.resend.state).toBe(byService.resend.mode);
    expect(byService.resend.lastIssue.errorCode).toEqual(expect.any(String));
    expect(JSON.stringify(status.body)).not.toMatch(/sk-|whsec_|re_[A-Za-z0-9]{8}/);
    const page = await get('admin', '/api/admin/integrations/events?service=resend&outcome=blocked&pageSize=1');
    expect(page.body).toMatchObject({ page: 1, pageSize: 1 });
    expect(page.body.total).toBeGreaterThanOrEqual(2);
    expect(page.body.items).toHaveLength(1);
    expect((await get('admin', '/api/admin/integrations/events?service=otro')).status).toBe(400);
  });

  test('la aplicación no modifica la evidencia y la retención borra lo antiguo', async () => {
    await expect(models.sequelize.query("UPDATE integration_logs SET outcome = 'success'")).rejects.toMatchObject({
      original: { code: '42501' },
    });
    const total = await models.IntegrationLog.count();
    expect(await integrations.purge(new Date(Date.now() + 91 * 24 * 60 * 60 * 1000))).toBe(total);
  });
});

describe('RF-15 · perfil propio', () => {
  test.each(['titular', 'gestor', 'admin'])('%s consulta y actualiza solo su nombre', async (who) => {
    const before = await get(who, '/api/account/profile');
    expect(before.status).toBe(200);
    expect(before.body.profile).toEqual({
      fullName: `Persona Sintética ${who}`,
      email: `${who}${DOMAIN}`,
      role: users[who].role,
    });
    const response = await patch(who, { fullName: `  Nombre Nuevo ${who}  ` });
    expect(response.status).toBe(200);
    expect(response.body.profile.fullName).toBe(`Nombre Nuevo ${who}`);
    const row = await models.User.findByPk(users[who].id);
    expect(row).toMatchObject({ fullName: `Nombre Nuevo ${who}`, role: users[who].role, status: 'active' });
    expect(await models.User.count({ where: { fullName: `Persona Sintética otro` } })).toBe(1);
    expect(
      await models.AuditLog.count({ where: { actorUserId: users[who].id, action: 'privacy.rectified' } }),
    ).toBeGreaterThanOrEqual(1);
  });

  test.each([
    [{ fullName: 'Nombre Válido', role: 'platform_admin' }],
    [{ fullName: 'Nombre Válido', organizationId: '00000000-0000-4000-8000-000000000000' }],
    [{ fullName: 'Nombre Válido', userId: '00000000-0000-4000-8000-000000000000' }],
    [{ email: 'nuevo@integraciones.example.test' }],
    [{ fullName: 'A' }],
    [{ fullName: 'Con\u0000control' }],
  ])('rechaza campos ajenos o inválidos: %j', async (body) => {
    expect((await patch('titular', body)).status).toBe(400);
  });

  test('sin sesión responde 401', async () => {
    expect((await request(app).get('/api/account/profile')).status).toBe(401);
    expect((await request(app).patch('/api/account/profile').send({ fullName: 'Nadie' })).status).toBe(401);
  });
});

describe('RF-14 · estado de entrega', () => {
  const notice = (userId, key, channel, extra = {}) =>
    models.Notification.create({
      userId,
      channel,
      type: 'policy_renewal',
      title: 'Renovación próxima',
      body: 'Aviso sintético',
      dedupeKey: `${key}:${channel}`,
      ...extra,
    });
  const CASES = [
    ['pending', null, 'pending', null],
    ['accepted', null, 'accepted', null],
    ['delivered', null, 'delivered', null],
    ['failed', 'provider_bounced', 'failed', null],
    ['disabled', 'provider_disabled', 'not_sent', 'provider_disabled'],
    ['disabled', 'preference_off', 'not_sent', 'preference_off'],
    ['simulated', null, 'not_sent', 'simulated'],
    [null, null, 'unknown', null],
  ];

  test('distingue cada estado, sin exponer códigos del proveedor ni avisos ajenos', async () => {
    const expected = {};
    for (const [index, [deliveryStatus, deliveryErrorCode, status, reason]] of CASES.entries()) {
      const own = await notice(users.titular.id, `rf14-${index}`, 'in_app');
      await notice(users.titular.id, `rf14-${index}`, 'email', { deliveryStatus, deliveryErrorCode });
      expected[own.id] = { status, reason };
    }
    const without = await notice(users.titular.id, 'rf14-sin-correo', 'in_app');
    expected[without.id] = { status: 'not_sent', reason: 'not_requested' };
    // Un correo ajeno con la clave gemela nunca se asocia.
    await notice(users.otro.id, 'rf14-sin-correo', 'email', { deliveryStatus: 'delivered' });

    const response = await get('titular', '/api/notifications');
    const seen = Object.fromEntries(
      response.body.notifications.map(({ id, emailDelivery: { status, reason } }) => [id, { status, reason }]),
    );
    expect(seen).toEqual(expected);
    expect(JSON.stringify(response.body)).not.toContain('provider_bounced');
    expect((await get('otro', '/api/notifications')).body.notifications).toEqual([]);
  });

  test('solo un evento del proveedor convierte «aceptado» en «entregado»', async () => {
    const own = await notice(users.titular.id, 'rf14-evento', 'in_app');
    const email = await notice(users.titular.id, 'rf14-evento', 'email', { deliveryStatus: 'accepted' });
    const state = async () =>
      (await get('titular', '/api/notifications')).body.notifications.find((item) => item.id === own.id).emailDelivery;
    expect((await state()).status).toBe('accepted');
    await transactional.recordProviderEvent({ type: 'email.delivered', notificationId: email.id });
    expect(await state()).toMatchObject({ status: 'delivered', updatedAt: expect.any(String) });
    const read = await request(app)
      .post(`/api/notifications/${own.id}/read`)
      .set('Authorization', `Bearer ${tokens.titular}`);
    expect(read.body.notification.emailDelivery.status).toBe('delivered');
  });
});
