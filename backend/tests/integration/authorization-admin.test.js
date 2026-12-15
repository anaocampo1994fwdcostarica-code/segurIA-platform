// Tarea 1.6: administración de organizaciones y asignación de roles contra seguria_test. Solo datos sintéticos.
const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const security = require('../../src/config/security');
const { sequelize, AuthSession, Organization, OrganizationMembership, User } = require('../../src/database/models');
const { resetAuthRateLimits } = require('../../src/modules/identity-access/auth.routes');
const { hashPassword } = require('../../src/modules/identity-access/password.service');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);

const DOMAIN = '@authz-admin.example.test';
const LEGAL_PREFIX = 'SINT-AUTHZ-ADM-';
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
const send = (method, path, token, body) =>
  request(app)[method](path).set('Authorization', `Bearer ${token}`).send(body);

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

describe('administración de organizaciones', () => {
  test('crea, valida, evita duplicados y lista', async () => {
    const created = await send('post', '/api/admin/organizations', await token('admin'), {
      name: 'Aseguradora Sintética C',
      legalId: `${LEGAL_PREFIX}C`,
    });
    expect(created.status).toBe(201);
    expect(created.body.organization).toMatchObject({ name: 'Aseguradora Sintética C', isActive: true });
    const duplicate = await send('post', '/api/admin/organizations', await token('admin'), {
      name: 'Otra',
      legalId: `${LEGAL_PREFIX}C`,
    });
    expect(duplicate.status).toBe(409);
    const invalid = await send('post', '/api/admin/organizations', await token('admin'), {
      name: 'X',
      legalId: '1',
      isActive: 1,
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('VALIDATION_ERROR');
    const list = await get('/api/admin/organizations', await token('admin'));
    expect(list.body.organizations.map((o) => o.legalId)).toEqual(
      expect.arrayContaining([`${LEGAL_PREFIX}A`, `${LEGAL_PREFIX}B`, `${LEGAL_PREFIX}C`]),
    );
  });

  test('desactivar una organización revoca las sesiones de sus gestores', async () => {
    await token('managerA');
    await token('managerB');
    const res = await send('patch', `/api/admin/organizations/${orgA.id}`, await token('admin'), { isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.organization.isActive).toBe(false);
    const open = await AuthSession.count({ where: { userId: users.managerA.id, revokedAt: null } });
    expect(open).toBe(0);
    const revoked = await AuthSession.findOne({ where: { userId: users.managerA.id } });
    expect(revoked.revokedReason).toBe('admin');
    expect((await get('/api/auth/me', await token('managerA'))).status).toBe(401);
    expect((await get('/api/auth/me', await token('managerB'))).status).toBe(200);
  });
});

describe('asignación de roles y escalamiento de privilegios', () => {
  const access = (token, userId, body) => send('put', `/api/admin/users/${userId}/access`, token, body);

  test('asegurado → gestor de una organización activa, con revocación de sesiones', async () => {
    await token('insured');
    const res = await access(await token('admin'), users.insured.id, {
      role: 'insurer_manager',
      organizationId: orgB.id,
    });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: 'insurer_manager', organizationId: orgB.id, sessionsRevoked: true });
    expect((await get('/api/auth/me', await token('insured'))).status).toBe(401);
    const relogin = await tokenFor('asegurado');
    expect((await get('/api/organizations/current', relogin)).body.organization.id).toBe(orgB.id);
  });

  test('gestor → asegurado elimina la membresía', async () => {
    const res = await access(await token('admin'), users.managerA.id, { role: 'insured' });
    expect(res.body.user).toMatchObject({ role: 'insured', organizationId: null });
    expect(await OrganizationMembership.count({ where: { userId: users.managerA.id } })).toBe(0);
  });

  test('cambio de organización del gestor revoca sesiones; sin cambios no revoca', async () => {
    const same = await access(await token('admin'), users.managerA.id, {
      role: 'insurer_manager',
      organizationId: orgA.id,
    });
    expect(same.body.user.sessionsRevoked).toBe(false);
    expect((await get('/api/auth/me', await token('managerA'))).status).toBe(200);
    const moved = await access(await token('admin'), users.managerA.id, {
      role: 'insurer_manager',
      organizationId: orgB.id,
    });
    expect(moved.body.user.sessionsRevoked).toBe(true);
    expect((await get('/api/auth/me', await token('managerA'))).status).toBe(401);
  });

  test('rechaza conceder platform_admin, cambiarse a sí mismo, tocar a otro admin y campos extra', async () => {
    const other = await createUser('admin2', 'platform_admin');
    expect((await access(await token('admin'), users.insured.id, { role: 'platform_admin' })).status).toBe(400);
    expect((await access(await token('admin'), users.admin.id, { role: 'insured' })).body.error).toBe(
      'SELF_ACCESS_CHANGE',
    );
    expect((await access(await token('admin'), other.id, { role: 'insured' })).status).toBe(403);
    expect(
      (await access(await token('admin'), users.insured.id, { role: 'insured', organizationId: orgA.id })).status,
    ).toBe(400);
    expect((await access(await token('admin'), users.insured.id, { role: 'insurer_manager' })).status).toBe(400);
    expect((await User.findByPk(users.insured.id)).role).toBe('insured');
  });

  test('organización inexistente o inactiva; usuario inexistente', async () => {
    await Organization.update({ isActive: false }, { where: { id: orgB.id } });
    expect(
      (await access(await token('admin'), users.insured.id, { role: 'insurer_manager', organizationId: orgB.id })).body
        .error,
    ).toBe('ORGANIZATION_INACTIVE');
    expect(
      (
        await access(await token('admin'), users.insured.id, {
          role: 'insurer_manager',
          organizationId: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(404);
    expect(
      (await access(await token('admin'), '00000000-0000-4000-8000-000000000001', { role: 'insured' })).status,
    ).toBe(404);
  });

  test('un gestor no puede asignarse roles ni promover a otros', async () => {
    const res = await access(await token('managerA'), users.insured.id, {
      role: 'insurer_manager',
      organizationId: orgA.id,
    });
    expect(res.status).toBe(403);
  });

  test('búsqueda por correo devuelve solo metadatos de cuenta', async () => {
    const res = await get(`/api/admin/users?email=GESTORA${DOMAIN.toUpperCase()}`, await token('admin'));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.user).sort()).toEqual(['email', 'fullName', 'id', 'organizationId', 'role', 'status']);
    expect(res.body.user.organizationId).toBe(orgA.id);
    expect((await get(`/api/admin/users?email=nadie${DOMAIN}`, await token('admin'))).status).toBe(404);
  });
});
