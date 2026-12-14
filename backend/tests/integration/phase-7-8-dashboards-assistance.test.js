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

const DOMAIN = '@phase78.example.test';
const LEGAL_PREFIX = 'SINT-PHASE78-';
const PASSWORD = 'Frase de prueba sintética 2026';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
let passwordHash;
let organizationA;
let organizationB;
let tokens;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(models.sequelize, async (transaction) => {
    const organizations = await models.Organization.findAll({
      where: { legalId: { [Op.startsWith]: LEGAL_PREFIX } },
      attributes: ['id'],
      transaction,
    });
    const organizationIds = organizations.map((row) => row.id);
    await models.AssistanceContact.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.AssistanceProvider.destroy({ where: { organizationId: organizationIds }, transaction });
    const people = await models.User.findAll({
      where: { email: { [Op.endsWith]: DOMAIN } },
      attributes: ['id'],
      transaction,
    });
    const userIds = people.map((row) => row.id);
    await deleteAuthArtifacts(transaction, userIds);
    await models.OrganizationMembership.destroy({ where: { userId: userIds }, transaction });
    await models.User.destroy({ where: { id: userIds }, transaction });
    await models.OrganizationMembership.destroy({ where: { organizationId: organizationIds }, transaction });
    await models.Organization.destroy({ where: { id: organizationIds }, transaction });
  });
}

async function createUser(local, role, organizationId = null) {
  const user = await createTestUser(models.User, {
    fullName: `Persona sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
  });
  if (organizationId) await models.OrganizationMembership.create({ userId: user.id, organizationId });
  return user;
}

async function tokenFor(local) {
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken;
}

const get = (path, role) => request(app).get(path).set('Authorization', `Bearer ${tokens[role]}`);
const send = (method, path, role, body) =>
  request(app)[method](path).set('Authorization', `Bearer ${tokens[role]}`).send(body);

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
  await clear();
  await resetAuthRateLimits();
  organizationA = await models.Organization.create({
    name: 'Aseguradora sintética fase 7 A',
    legalId: `${LEGAL_PREFIX}A`,
  });
  organizationB = await models.Organization.create({
    name: 'Aseguradora sintética fase 7 B',
    legalId: `${LEGAL_PREFIX}B`,
  });
  await Promise.all([
    createUser('insured', 'insured'),
    createUser('manager-a', 'insurer_manager', organizationA.id),
    createUser('manager-b', 'insurer_manager', organizationB.id),
    createUser('admin', 'platform_admin'),
  ]);
  tokens = {
    insured: await tokenFor('insured'),
    managerA: await tokenFor('manager-a'),
    managerB: await tokenFor('manager-b'),
    admin: await tokenFor('admin'),
  };
});

afterAll(async () => {
  await clear();
  await models.sequelize.close();
});

test('M06/M11: directorio institucional con autorización por organización y rol', async () => {
  const created = await send('post', '/api/organizations/current/providers', 'managerA', {
    name: 'Proveedor de prueba institucional',
    dataOrigin: 'institutional',
    category: 'medical',
    policyType: 'medical',
    details: {
      provinceCode: '1',
      cantonCode: '101',
      districtCode: '10101',
      address: 'Dirección sintética',
      paymentMode: 'direct',
      appointmentRequired: true,
      plans: ['Plan sintético'],
    },
    specialty: null,
    services: ['orientación'],
    location: null,
    serviceArea: 'Costa Rica',
    sourceName: 'Fuente sintética',
    sourceUrl: null,
    sourceUpdatedAt: new Date().toISOString().slice(0, 10),
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveUntil: null,
    visibility: 'insured',
    verificationConfirmed: true,
  });
  expect(created.status).toBe(201);
  const providerId = created.body.provider.id;
  expect(created.body.provider.details).toMatchObject({ districtCode: '10101', paymentMode: 'direct' });
  expect((await get('/api/organizations/current/providers', 'managerA')).body.providers[0].policyType).toBe('medical');
  expect((await get('/api/providers', 'managerA')).status).toBe(403);
  expect((await get('/api/organizations/current/providers', 'managerB')).body.providers).toEqual([]);
  expect(
    (
      await send('patch', `/api/organizations/current/providers/${providerId}`, 'managerB', {
        name: 'Intento de cambio ajeno',
      })
    ).status,
  ).toBe(404);
  const path = `/api/organizations/current/providers/${providerId}`;
  await send('patch', path, 'managerA', { visibility: 'organization' });
  const patched = await send('patch', path, 'managerA', { status: 'inactive' });
  expect(patched.status).toBe(200);
  expect(patched.body.provider).toMatchObject({
    status: 'inactive',
    visibility: 'organization',
    services: ['orientación'],
  });
  expect(
    (await send('patch', path, 'managerA', { effectiveUntil: '2000-01-01', verificationConfirmed: true })).status,
  ).toBe(400);
  expect((await get('/api/providers', 'insured')).status).toBe(200);
  expect((await get('/api/assistance', 'insured')).body.overview.emergency.number).toBe('911');
  expect((await get('/api/assistance', 'managerA')).status).toBe(403);
});

test('M01/M14/M15: paneles se limitan al rol y las estadísticas suprimen cohortes pequeñas', async () => {
  const [insuredDashboard, businessDashboard, platformDashboard] = await Promise.all([
    get('/api/dashboard', 'insured'),
    get('/api/organizations/current/business', 'managerA'),
    get('/api/admin/dashboard', 'admin'),
  ]);
  expect(insuredDashboard.status).toBe(200);
  expect(insuredDashboard.body.dashboard.ai.automaticRequests).toBe(false);
  expect(businessDashboard.status).toBe(200);
  expect(businessDashboard.body.dashboard.statistics).toMatchObject({ available: false, minimumCohort: 5 });
  expect(platformDashboard.status).toBe(200);
  expect((await get('/api/dashboard', 'managerA')).status).toBe(403);
  expect((await get('/api/organizations/current/business', 'insured')).status).toBe(403);
  expect((await get('/api/admin/dashboard', 'managerA')).status).toBe(403);
});
