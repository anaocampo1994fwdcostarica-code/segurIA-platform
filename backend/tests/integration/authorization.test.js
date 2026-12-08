// Tarea 1.6: autorización por rol y organización contra seguria_test. Solo datos sintéticos.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const { sequelize, Organization, OrganizationMembership, User } = require('../../src/database/models');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, setTestRole, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);

const DOMAIN = '@authz.example.test';
const LEGAL_PREFIX = 'SINT-AUTHZ-';
const ORIGIN = security.CORS_ALLOWED_ORIGINS[0];
const PASSWORD = 'frase sintética de autorización 2026';
let passwordHash;

async function clear() {
  await releaseTestAdmins();
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    const ids = users.map((row) => row.id);
    await deleteAuthArtifacts(transaction, ids);
    await User.destroy({ where: { id: ids }, transaction });
    const orgs = await Organization.findAll({ where: { legalId: { [Op.startsWith]: LEGAL_PREFIX } }, transaction });
    await OrganizationMembership.destroy({ where: { organizationId: orgs.map((o) => o.id) }, transaction });
    await Organization.destroy({ where: { id: orgs.map((o) => o.id) }, transaction });
  });
}

const createOrg = (suffix, isActive = true) =>
  Organization.create({ name: `Aseguradora Sintética ${suffix}`, legalId: `${LEGAL_PREFIX}${suffix}`, isActive });

async function createUser(local, role = 'insured', organizationId = null, overrides = {}) {
  const user = await createTestUser(User, {
    fullName: `Persona Sintética ${local}`,
    email: `${local}${DOMAIN}`,
    passwordHash,
    role,
    status: 'active',
    emailVerifiedAt: new Date(),
    ...overrides,
  });
  if (organizationId) await OrganizationMembership.create({ userId: user.id, organizationId });
  return user;
}

async function tokenFor(local) {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: `${local}${DOMAIN}`, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.accessToken;
}

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

let orgA;
let orgB;
let tokens;
const LOCALS = { insured: 'asegurado', managerA: 'gestora', managerB: 'gestorb', admin: 'admin' };
// Inicio de sesión perezoso: el limitador global (100 peticiones/ventana) cubre todo el archivo.
async function token(who) {
  tokens[who] ??= await tokenFor(LOCALS[who]);
  return tokens[who];
}
let users;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});
beforeEach(async () => {
  await clear();
  await resetAuthRateLimits();
  orgA = await createOrg('A');
  orgB = await createOrg('B');
  users = {
    insured: await createUser('asegurado'),
    managerA: await createUser('gestora', 'insurer_manager', orgA.id),
    managerB: await createUser('gestorb', 'insurer_manager', orgB.id),
    admin: await createUser('admin', 'platform_admin'),
  };
  tokens = {};
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

describe('identidad y organización vigente', () => {
  test('/me incluye la organización del gestor y null para los demás roles', async () => {
    const manager = await get('/api/auth/me', await token('managerA'));
    expect(manager.body.user.organization).toEqual({ id: orgA.id, name: orgA.name, isActive: true });
    const insured = await get('/api/auth/me', await token('insured'));
    expect(insured.body.user.organization).toBeNull();
  });
});

describe('autorización por rol (denegación por defecto)', () => {
  test.each(['insured', 'managerA'])('%s no accede a /api/admin', async (who) => {
    for (const path of ['/api/admin/organizations', `/api/admin/users?email=admin${DOMAIN}`]) {
      const res = await get(path, await token(who));
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'FORBIDDEN', message: 'No tiene permisos para realizar esta acción' });
    }
  });

  test('sin token: 401; asegurado en rutas institucionales: 403', async () => {
    expect((await request(app).get('/api/organizations/current')).status).toBe(401);
    expect((await get('/api/organizations/current', await token('insured'))).status).toBe(403);
    expect((await get(`/api/organizations/${orgA.id}`, await token('insured'))).status).toBe(403);
  });

  test('el rol se lee de la base: degradar en BD surte efecto sin nuevo token', async () => {
    setTestRole(users.admin.id, 'insured');
    expect((await get('/api/admin/organizations', await token('admin'))).status).toBe(403);
  });
});

describe('aislamiento entre organizaciones (IDOR)', () => {
  test('el gestor ve su organización y recibe 404 para la ajena o inexistente', async () => {
    const current = await get('/api/organizations/current', await token('managerA'));
    expect(current.status).toBe(200);
    expect(current.body.organization.id).toBe(orgA.id);
    expect((await get(`/api/organizations/${orgA.id}`, await token('managerA'))).status).toBe(200);
    const foreign = await get(`/api/organizations/${orgB.id}`, await token('managerA'));
    expect(foreign.status).toBe(404);
    expect(foreign.body.error).toBe('NOT_FOUND');
    expect((await get('/api/organizations/00000000-0000-4000-8000-000000000000', await token('managerA'))).status).toBe(
      404,
    );
    expect((await get('/api/organizations/no-uuid', await token('managerA'))).status).toBe(404);
  });

  test('parámetros del cliente no cambian la organización', async () => {
    const res = await get(`/api/organizations/current?organizationId=${orgB.id}`, await token('managerA'));
    expect(res.body.organization.id).toBe(orgA.id);
  });

  test('gestor de una organización desactivada o sin membresía: ORGANIZATION_REQUIRED', async () => {
    await Organization.update({ isActive: false }, { where: { id: orgB.id } });
    const res = await get('/api/organizations/current', await token('managerB'));
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('ORGANIZATION_REQUIRED');
    expect((await get(`/api/organizations/${orgB.id}`, await token('managerB'))).status).toBe(404);
  });

  test('el administrador lee metadatos de cualquier organización', async () => {
    expect((await get(`/api/organizations/${orgB.id}`, await token('admin'))).status).toBe(200);
  });
});

describe('usuarios suspendidos y registro público', () => {
  test('una cuenta suspendida pierde el acceso de inmediato', async () => {
    await token('managerA');
    await User.update({ status: 'suspended' }, { where: { id: users.managerA.id } });
    expect((await get('/api/organizations/current', await token('managerA'))).status).toBe(401);
  });

  test('el registro público no acepta un rol', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Origin', ORIGIN)
      .send({
        fullName: 'Persona Sintética Registro',
        email: `registro${DOMAIN}`,
        password: PASSWORD,
        role: 'platform_admin',
      });
    expect(res.status).toBe(400);
    expect(await User.count({ where: { email: `registro${DOMAIN}` } })).toBe(0);
  });
});
