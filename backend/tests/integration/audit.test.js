// RF-25 / HU-25 contra seguria_test: registro, inmutabilidad, autorización y ausencia de secretos.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const models = require('../../src/database/models');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@auditoria.example.test';
const PASSWORD = 'Frase sintética de auditoría 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const users = {};
const tokens = {};

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const rows = await models.User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = rows.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await models.User.destroy({ where: { id: ids }, transaction });
  });
}

const login = (local, password = PASSWORD) =>
  request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password });
const query = (who, params = '') =>
  request(app).get(`/api/admin/audit-logs${params}`).set('Authorization', `Bearer ${tokens[who]}`);

beforeAll(async () => {
  await clear();
  await resetAuthRateLimits();
  const passwordHash = await hashPassword(PASSWORD);
  for (const [local, role] of [
    ['admin', 'platform_admin'],
    ['titular', 'insured'],
    ['gestor', 'insurer_manager'],
  ]) {
    users[local] = await createTestUser(models.User, {
      fullName: `Persona Sintética ${local}`,
      email: `${local}${DOMAIN}`,
      passwordHash,
      role,
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    const response = await login(local);
    expect(response.status).toBe(200);
    tokens[local] = response.body.accessToken;
  }
});
afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('registra éxito y rechazo con correlación del servidor y sin datos sensibles', async () => {
  const failed = await login('titular', 'contraseña equivocada sintética').set('X-Request-Id', 'del-cliente');
  expect(failed.status).toBe(401);
  const correlationId = failed.headers['x-request-id'];
  expect(correlationId).toMatch(/^[0-9a-f-]{36}$/);
  const row = await models.AuditLog.findOne({ where: { correlationId }, raw: true });
  expect(row).toMatchObject({ action: 'auth.login', outcome: 'denied', actorUserId: null, resourceId: null });
  expect(row.occurredAt).toBeInstanceOf(Date);
  expect(JSON.stringify(row)).not.toMatch(/titular@|equivocada/);

  const ok = await models.AuditLog.findOne({
    where: { actorUserId: users.titular.id, action: 'auth.login', outcome: 'success' },
    raw: true,
  });
  expect(ok.actorRole).toBe('insured');
  expect(JSON.stringify(ok)).not.toContain(tokens.titular);
});

test('la bitácora no admite modificación, borrado ni vaciado desde la aplicación', async () => {
  const where = { actorUserId: users.titular.id };
  await expect(models.AuditLog.update({ outcome: 'failure' }, { where })).rejects.toThrow();
  await expect(models.AuditLog.destroy({ where })).rejects.toThrow();
  await expect(models.sequelize.query('TRUNCATE audit_logs')).rejects.toThrow();
  expect(await models.AuditLog.count({ where })).toBeGreaterThan(0);
});

test('solo platform_admin consulta, con filtros, paginación y validación estricta', async () => {
  await request(app).get('/api/admin/audit-logs').expect(401);
  await query('titular').expect(403);
  await query('gestor').expect(403);

  const page = await query('admin', `?actorId=${users.admin.id}&action=auth.login&pageSize=1`).expect(200);
  expect(page.body).toMatchObject({ page: 1, pageSize: 1, total: 1 });
  expect(Object.keys(page.body.items[0]).sort()).toEqual([
    'action',
    'actorRole',
    'actorUserId',
    'correlationId',
    'detailCode',
    'id',
    'occurredAt',
    'organizationId',
    'outcome',
    'resourceId',
    'resourceType',
  ]);
  const empty = await query('admin', `?actorId=${users.admin.id}&to=2000-01-01T00:00:00Z`).expect(200);
  expect(empty.body.total).toBe(0);
  await query('admin', '?outcome=denied&from=2000-01-01T00:00:00Z').expect(200);
  await query('admin', '?email=x').expect(400);
  await query('admin', '?pageSize=500').expect(400);
  await query('admin', '?action=inventada').expect(400);
});

test('operaciones administrativas y de privacidad quedan registradas con su actor', async () => {
  const auth = (who) => ({ Authorization: `Bearer ${tokens[who]}` });
  await request(app).get(`/api/admin/users?email=gestor${DOMAIN}`).set(auth('admin')).expect(200);
  await request(app).get('/api/privacy/export').set(auth('titular')).expect(200);
  const actions = async (id) =>
    (await models.AuditLog.findAll({ where: { actorUserId: id }, raw: true })).map((row) => row.action);
  expect(await actions(users.admin.id)).toContain('admin.user_lookup');
  expect(await actions(users.titular.id)).toContain('privacy.exported');
});
