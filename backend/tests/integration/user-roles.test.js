// C03 (ADR 0028) contra seguria_test y con el rol de la APLICACIÓN: las restricciones deben
// impedir asignaciones inválidas aunque se salte la API.
const { Op } = require('sequelize');
const { sequelize, Organization, OrganizationMembership, User, UserRole } = require('../../src/database/models');
const { withTestDatabase } = require('../support/assert-test-database');
const { deleteAuthArtifacts } = require('../support/auth-fixtures');
const { createTestUser, releaseTestAdmins } = require('../support/test-admin');

jest.setTimeout(60_000);
const DOMAIN = '@roles.example.test';
const LEGAL_ID = 'SINT-ROLES-1';
let organization;
let counter = 0;

const createUser = (role) =>
  createTestUser(User, {
    fullName: 'Persona Sintética',
    email: `usuario-${(counter += 1)}${DOMAIN}`,
    passwordHash: 'hash-sintetico',
    status: 'active',
    emailVerifiedAt: new Date(),
    ...(role && { role }),
  });
const DENIED = { original: { code: 'SG002' } };
const sql = (text, replacements) => sequelize.query(text, { replacements });
const assigned = async (userId) =>
  (await UserRole.findAll({ where: { userId }, raw: true })).map((row) => row.roleCode);
const assign = (userId, roleCode, transaction) => UserRole.update({ roleCode }, { where: { userId }, transaction });
const roleCopy = async (id) => (await User.findByPk(id)).role;

async function clear() {
  await releaseTestAdmins();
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

// R107: todas las vías siguientes usan la conexión REAL de la aplicación (seguria_test_app).
const account = (email, role) => ({
  fullName: 'Persona Sintética',
  email,
  passwordHash: 'hash-sintetico',
  role,
  status: 'active',
  emailVerifiedAt: new Date(),
});

test('la aplicación no crea administradores: alta, SQL directo ni upsert', async () => {
  const emails = [`alta${DOMAIN}`, `sql${DOMAIN}`];
  await expect(User.create(account(emails[0], 'platform_admin'))).rejects.toMatchObject(DENIED);
  await expect(
    sql(
      `INSERT INTO users (email, full_name, password_hash, role, status, email_verified_at)
       VALUES (:email, 'Persona Sintética', 'hash-sintetico', 'platform_admin', 'active', now())`,
      { email: emails[1] },
    ),
  ).rejects.toMatchObject(DENIED);
  const user = await createUser('insured');
  for (const statement of [
    "UPDATE user_roles SET role_code = 'platform_admin' WHERE user_id = :id",
    `INSERT INTO user_roles (user_id, role_code) VALUES (:id, 'platform_admin')
     ON CONFLICT (user_id) DO UPDATE SET role_code = 'platform_admin'`,
  ]) {
    await expect(sql(statement, { id: user.id })).rejects.toMatchObject(DENIED);
  }
  expect(await User.count({ where: { email: emails } })).toBe(0);
  expect(await assigned(user.id)).toEqual(['insured']);
});

test('la aplicación no degrada, borra la asignación ni recrea un administrador', async () => {
  const admin = await createUser('platform_admin');
  await expect(assign(admin.id, 'insured')).rejects.toMatchObject(DENIED);
  await expect(UserRole.destroy({ where: { userId: admin.id } })).rejects.toMatchObject(DENIED);
  expect(await assigned(admin.id)).toEqual(['platform_admin']);
  // R110: tampoco puede borrar la cuenta ni recrearla con el mismo rol.
  await expect(admin.destroy()).rejects.toMatchObject(DENIED);
  await expect(sql('DELETE FROM users WHERE id = :id', { id: admin.id })).rejects.toMatchObject(DENIED);
  await expect(User.create(account(`otro-${admin.email}`, 'platform_admin'))).rejects.toMatchObject(DENIED);
  expect(await assigned(admin.id)).toEqual(['platform_admin']);
});

test('R110: el estado de un administrador solo sigue su ciclo legítimo', async () => {
  const admin = await createUser('platform_admin');
  const setStatus = (status) => User.update({ status }, { where: { id: admin.id } });
  for (const status of ['suspended', 'locked', 'deleted', 'pending_email_verification']) {
    await expect(setStatus(status)).rejects.toMatchObject(DENIED);
  }
  // Los cambios que no tocan el estado (nombre, recuperación de contraseña) siguen disponibles.
  await User.update({ fullName: 'Administración Sintética' }, { where: { id: admin.id } });
  await setStatus('pending_deletion');
  await expect(setStatus('active')).rejects.toMatchObject(DENIED);
  await setStatus('deleted');
});

test('R110: la aplicación no puede antedatar la auditoría', async () => {
  const [[row]] = await sequelize.query(`INSERT INTO audit_logs (occurred_at, action, outcome, correlation_id)
    VALUES ('2000-01-01', 'auth.login', 'success', gen_random_uuid()) RETURNING occurred_at`);
  expect(Date.now() - new Date(row.occurred_at).getTime()).toBeLessThan(60_000);
});

test('la aplicación no hereda el rol permutando ids ni reactiva un administrador eliminado', async () => {
  const admin = await createUser('platform_admin');
  const user = await createUser('insured');
  await expect(User.update({ email: `robo${DOMAIN}` }, { where: { id: admin.id } })).rejects.toMatchObject(DENIED);
  await expect(sql('UPDATE users SET id = gen_random_uuid() WHERE id = :id', { id: user.id })).rejects.toMatchObject(
    DENIED,
  );
  await expect(
    sql(
      `WITH moved AS (UPDATE users SET id = gen_random_uuid() WHERE id = :admin RETURNING id)
       UPDATE users SET id = :admin, role = 'platform_admin' FROM moved WHERE users.id = :id`,
      { admin: admin.id, id: user.id },
    ),
  ).rejects.toMatchObject(DENIED);
  await admin.update({ status: 'pending_deletion' });
  await admin.update({ status: 'deleted' });
  await expect(User.update({ status: 'active' }, { where: { id: admin.id } })).rejects.toMatchObject(DENIED);
  await expect(User.update({ passwordHash: 'otro' }, { where: { id: admin.id } })).rejects.toMatchObject(DENIED);
  expect(await roleCopy(user.id)).toBe('insured');
});

test('la aplicación no puede saltarse las guardas: sin propiedad, privilegios ni funciones elevadas', async () => {
  const [[row]] = await sequelize.query(`SELECT
    pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = 'user_roles'::regclass), 'MEMBER') AS owner,
    (SELECT rolsuper OR rolbypassrls OR rolcreaterole FROM pg_roles WHERE rolname = current_user) AS elevated,
    has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
    (SELECT count(*)::int FROM pg_proc WHERE prosecdef AND pronamespace = 'public'::regnamespace) AS definers`);
  expect(row).toEqual({ owner: false, elevated: false, can_create: false, definers: 0 });
  for (const statement of [
    'ALTER TABLE user_roles DISABLE TRIGGER user_roles_guard',
    'SET session_replication_role = replica',
    'DROP TRIGGER users_identity_guard ON users',
  ]) {
    await expect(sequelize.query(statement)).rejects.toMatchObject({ original: { code: '42501' } });
  }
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
      'assert_membership_role','users_identity_guard','reject_closed_account','users_admin_guard',
      'audit_logs_stamp')`);
  expect(rows).toHaveLength(9);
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
