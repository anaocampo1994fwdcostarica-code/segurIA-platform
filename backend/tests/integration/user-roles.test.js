// C03 (ADR 0028) contra seguria_test y con el rol de la APLICACIÓN: las restricciones deben
// impedir asignaciones inválidas aunque se salte la API.
const { Op } = require('sequelize');
const { sequelize, Organization, OrganizationMembership, User, UserRole } = require('../../src/database/models');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');

jest.setTimeout(60_000);
const DOMAIN = '@roles.example.test';
const LEGAL_ID = 'SINT-ROLES-1';
let organization;
let counter = 0;

const createUser = (role) =>
  User.create({
    fullName: 'Persona Sintética',
    email: `usuario-${(counter += 1)}${DOMAIN}`,
    passwordHash: 'hash-sintetico',
    status: 'active',
    emailVerifiedAt: new Date(),
    ...(role && { role }),
  });
const assigned = async (userId) =>
  (await UserRole.findAll({ where: { userId }, raw: true })).map((row) => row.roleCode);
const assign = (userId, roleCode, transaction) => UserRole.update({ roleCode }, { where: { userId }, transaction });
const roleCopy = async (id) => (await User.findByPk(id)).role;

async function clear() {
  await withTestDatabase(sequelize, async (transaction) => {
    const users = await User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, transaction });
    await deleteAuthArtifacts(
      transaction,
      users.map((row) => row.id),
    );
    await User.destroy({ where: { id: users.map((row) => row.id) }, transaction });
    await Organization.destroy({ where: { legalId: LEGAL_ID }, transaction });
  });
}

beforeAll(async () => {
  await clear();
  organization = await Organization.create({ name: 'Aseguradora Sintética Roles', legalId: LEGAL_ID });
});
afterAll(async () => {
  await clear();
  await sequelize.close();
});

test('cada cuenta nace con exactamente un rol y se elimina con ella', async () => {
  for (const role of ['insured', 'insurer_manager', 'platform_admin']) {
    const user = await createUser(role);
    expect(await assigned(user.id)).toEqual([role]);
  }
  const user = await createUser();
  expect(await assigned(user.id)).toEqual(['insured']);
  await user.destroy();
  expect(await assigned(user.id)).toEqual([]);
});

test('rechaza segundo rol, rol inexistente, escritura de la copia y cuenta sin rol', async () => {
  const user = await createUser('insured');
  await expect(UserRole.create({ userId: user.id, roleCode: 'insurer_manager' })).rejects.toThrow();
  await expect(assign(user.id, 'superuser')).rejects.toThrow();
  await expect(User.update({ role: 'insurer_manager' }, { where: { id: user.id } })).rejects.toMatchObject({
    original: { code: 'SG002' },
  });
  await expect(UserRole.destroy({ where: { userId: user.id } })).rejects.toThrow();
  expect(await assigned(user.id)).toEqual(['insured']);
  expect(await roleCopy(user.id)).toBe('insured');
});

test('la aplicación no puede ascender una cuenta existente a platform_admin', async () => {
  const user = await createUser('insured');
  await expect(assign(user.id, 'platform_admin')).rejects.toMatchObject({ original: { code: 'SG002' } });
  await expect(
    sequelize.transaction(async (transaction) => {
      await UserRole.destroy({ where: { userId: user.id }, transaction });
      await UserRole.create({ userId: user.id, roleCode: 'platform_admin' }, { transaction });
    }),
  ).rejects.toMatchObject({ original: { code: 'SG002' } });
  expect(await roleCopy(user.id)).toBe('insured');
});

test('solo un gestor puede tener organización, y el cambio válido actualiza la copia', async () => {
  const insured = await createUser('insured');
  await expect(
    OrganizationMembership.create({ userId: insured.id, organizationId: organization.id }),
  ).rejects.toThrow();

  const manager = await createUser('insurer_manager');
  await OrganizationMembership.create({ userId: manager.id, organizationId: organization.id });
  await expect(assign(manager.id, 'insured')).rejects.toThrow();
  expect(await assigned(manager.id)).toEqual(['insurer_manager']);

  await sequelize.transaction(async (transaction) => {
    await assign(manager.id, 'insured', transaction);
    await OrganizationMembership.destroy({ where: { userId: manager.id }, transaction });
  });
  expect(await assigned(manager.id)).toEqual(['insured']);
  expect(await roleCopy(manager.id)).toBe('insured');
});

test('las funciones de los disparadores fijan su search_path con pg_temp al final', async () => {
  const [rows] = await sequelize.query(`SELECT proname, array_to_string(proconfig, ';') AS config FROM pg_proc
    WHERE proname IN ('users_seed_role','user_roles_sync_copy','users_role_guard','user_roles_guard',
      'assert_membership_role')`);
  expect(rows).toHaveLength(5);
  for (const row of rows) expect(row.config).toMatch(/^search_path=public, pg_temp$/);
});

test('el catálogo de roles es de solo lectura para la aplicación', async () => {
  const [rows] = await sequelize.query('SELECT code FROM roles ORDER BY code');
  expect(rows.map((row) => row.code)).toEqual(['insured', 'insurer_manager', 'platform_admin']);
  await expect(sequelize.query("INSERT INTO roles (code) VALUES ('insured')")).rejects.toMatchObject({
    original: { code: '42501' },
  });
  await expect(sequelize.query('DELETE FROM roles')).rejects.toMatchObject({ original: { code: '42501' } });
});
