// Tarea 1.6: esquemas y servicios de organizaciones y asignación de acceso con modelos simulados
// (sin base de datos). El comportamiento contra PostgreSQL lo cubren tests/integration/authorization*.
// La auditoría se prueba contra PostgreSQL (tests/integration/audit.test.js).
jest.mock('../../src/modules/platform-administration/audit.service', () => ({
  ...jest.requireActual('../../src/modules/platform-administration/audit.service'),
  record: jest.fn(),
}));
jest.mock('../../src/database/models', () => {
  const transaction = { LOCK: { UPDATE: 'UPDATE', SHARE: 'SHARE' } };
  return {
    __transaction: transaction,
    sequelize: { transaction: jest.fn(async (fn) => fn(transaction)) },
    Organization: { findByPk: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    OrganizationMembership: { findOne: jest.fn(), findAll: jest.fn(), create: jest.fn() },
    User: { findByPk: jest.fn(), findOne: jest.fn() },
    AuthSession: { update: jest.fn() },
    UserRole: { update: jest.fn() },
  };
});

const { ConnectionError, UniqueConstraintError } = require('sequelize');
const models = require('../../src/database/models');
const schema = require('../../src/modules/organizations/organization.schema');
const organizations = require('../../src/modules/organizations/organization.service');
const access = require('../../src/modules/identity-access/access-assignment.service');

const { Organization, OrganizationMembership, User, AuthSession, UserRole } = models;
const ORG = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const org = (over = {}) => ({
  id: ORG,
  name: 'Aseguradora Sintética',
  legalId: 'SINT-1',
  isActive: true,
  createdAt: new Date(0),
  update: jest.fn(async function update(values) {
    Object.assign(this, values);
  }),
  ...over,
});
const user = (over = {}) => ({
  id: USER,
  fullName: 'Persona Sintética',
  email: 'persona@example.test',
  role: 'insured',
  status: 'active',
  set: jest.fn(function set(key, value) {
    this[key] = value;
  }),
  update: jest.fn(async function update(values) {
    Object.assign(this, values);
  }),
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  AuthSession.update.mockResolvedValue([1]);
  UserRole.update.mockResolvedValue([1]);
});

describe('organization.schema', () => {
  test('crear: recorta, exige longitudes y rechaza campos extra o caracteres de control', () => {
    expect(schema.parseCreateOrganization({ name: '  Aseguradora  ', legalId: ' 1 ' })).toEqual({
      name: 'Aseguradora',
      legalId: '1',
    });
    for (const body of [
      { name: 'A', legalId: '1' },
      { name: 'Ok', legalId: '1', isActive: true },
      { name: 'Ok\u0007', legalId: '1' },
      undefined,
    ]) {
      expect(() => schema.parseCreateOrganization(body)).toThrow(
        expect.objectContaining({ status: 400, code: 'VALIDATION_ERROR' }),
      );
    }
  });

  test('asignación: solo insured o insurer_manager con organización; nunca platform_admin', () => {
    expect(schema.parseAssignAccess({ role: 'insured' })).toEqual({ role: 'insured' });
    expect(schema.parseAssignAccess({ role: 'insurer_manager', organizationId: ORG })).toEqual({
      role: 'insurer_manager',
      organizationId: ORG,
    });
    for (const body of [
      { role: 'platform_admin' },
      { role: 'insurer_manager' },
      { role: 'insured', organizationId: ORG },
      { role: 'broker' },
      undefined,
    ]) {
      expect(() => schema.parseAssignAccess(body)).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    }
  });

  test('estado, búsqueda e identificadores', () => {
    expect(schema.parseUpdateOrganizationStatus({ isActive: false })).toEqual({ isActive: false });
    expect(() => schema.parseUpdateOrganizationStatus({ isActive: 'no' })).toThrow();
    expect(schema.parseUserLookup({ email: ' A@Example.TEST ' })).toEqual({ email: 'a@example.test' });
    expect(() => schema.parseUserLookup({ email: 'x', role: 'admin' })).toThrow();
    expect(schema.parseId(ORG)).toBe(ORG);
    expect(() => schema.parseId('1 OR 1=1')).toThrow(expect.objectContaining({ status: 404, code: 'NOT_FOUND' }));
  });
});

describe('organization.service', () => {
  test('lectura, listado y creación (409 si el identificador legal ya existe)', async () => {
    Organization.findByPk.mockResolvedValueOnce(org()).mockResolvedValueOnce(null);
    expect(await organizations.getOrganization(ORG)).toMatchObject({ id: ORG, legalId: 'SINT-1' });
    await expect(organizations.getOrganization(ORG)).rejects.toMatchObject({ status: 404 });
    Organization.findAll.mockResolvedValue([org()]);
    expect(await organizations.listOrganizations()).toHaveLength(1);
    Organization.create.mockResolvedValueOnce(org());
    expect((await organizations.createOrganization({ name: 'A', legalId: 'B' })).id).toBe(ORG);
    Organization.create.mockRejectedValueOnce(new UniqueConstraintError({}));
    await expect(organizations.createOrganization({ name: 'A', legalId: 'B' })).rejects.toMatchObject({
      status: 409,
      code: 'ORGANIZATION_EXISTS',
    });
    Organization.create.mockRejectedValueOnce(new Error('otro'));
    await expect(organizations.createOrganization({ name: 'A', legalId: 'B' })).rejects.toThrow('otro');
  });

  test('base no disponible → 503', async () => {
    Organization.findAll.mockRejectedValue(new ConnectionError(new Error('down')));
    await expect(organizations.listOrganizations()).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  test('membresías: organización activa, metadatos y alta/cambio/baja', async () => {
    OrganizationMembership.findOne.mockResolvedValueOnce({ organization: { id: ORG, isActive: true } });
    expect(await organizations.getActiveOrganizationId(USER)).toBe(ORG);
    OrganizationMembership.findOne.mockResolvedValueOnce({ organization: { id: ORG, isActive: false } });
    expect(await organizations.getActiveOrganizationId(USER)).toBeNull();
    OrganizationMembership.findOne.mockResolvedValueOnce({ organization: { id: ORG, name: 'N', isActive: true } });
    expect(await organizations.getMembershipOrganization(USER)).toEqual({ id: ORG, name: 'N', isActive: true });
    OrganizationMembership.findOne.mockResolvedValueOnce(null);
    expect(await organizations.getMembershipOrganization(USER)).toBeNull();

    const tx = models.__transaction;
    const existing = { update: jest.fn(), destroy: jest.fn() };
    OrganizationMembership.findOne.mockResolvedValueOnce(null);
    await organizations.setMembership(USER, ORG, tx);
    expect(OrganizationMembership.create).toHaveBeenCalledWith(
      { userId: USER, organizationId: ORG },
      { transaction: tx },
    );
    OrganizationMembership.findOne.mockResolvedValueOnce(existing);
    await organizations.setMembership(USER, ORG, tx);
    expect(existing.update).toHaveBeenCalled();
    OrganizationMembership.findOne.mockResolvedValueOnce(existing);
    await organizations.setMembership(USER, null, tx);
    expect(existing.destroy).toHaveBeenCalled();
    OrganizationMembership.findOne.mockResolvedValueOnce(null);
    await organizations.setMembership(USER, null, tx);
  });

  test('assertAssignableOrganization: 404 inexistente, 409 inactiva', async () => {
    const tx = models.__transaction;
    Organization.findByPk.mockResolvedValueOnce(null);
    await expect(organizations.assertAssignableOrganization(ORG, tx)).rejects.toMatchObject({ status: 404 });
    Organization.findByPk.mockResolvedValueOnce(org({ isActive: false }));
    await expect(organizations.assertAssignableOrganization(ORG, tx)).rejects.toMatchObject({
      code: 'ORGANIZATION_INACTIVE',
    });
    Organization.findByPk.mockResolvedValueOnce(org());
    await expect(organizations.assertAssignableOrganization(ORG, tx)).resolves.toBeUndefined();
  });
});

describe('access-assignment.service', () => {
  test('desactivar una organización revoca las sesiones de sus gestores (motivo admin)', async () => {
    const row = org();
    Organization.findByPk.mockResolvedValueOnce(row);
    OrganizationMembership.findAll.mockResolvedValue([{ userId: USER }]);
    expect((await access.setOrganizationStatus(ORG, false)).isActive).toBe(false);
    expect(AuthSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ revokedReason: 'admin' }),
      expect.objectContaining({ where: expect.objectContaining({ revokedAt: null }) }),
    );
    Organization.findByPk.mockResolvedValueOnce(org({ isActive: false }));
    AuthSession.update.mockClear();
    await access.setOrganizationStatus(ORG, false);
    expect(AuthSession.update).not.toHaveBeenCalled();
    Organization.findByPk.mockResolvedValueOnce(null);
    await expect(access.setOrganizationStatus(ORG, true)).rejects.toMatchObject({ status: 404 });
  });

  test('localizar cuenta por correo: metadatos u 404', async () => {
    User.findOne.mockResolvedValueOnce(user());
    OrganizationMembership.findOne.mockResolvedValueOnce({ organizationId: ORG });
    expect(await access.findAccountByEmail('persona@example.test')).toMatchObject({ id: USER, organizationId: ORG });
    User.findOne.mockResolvedValueOnce(null);
    await expect(access.findAccountByEmail('x@example.test')).rejects.toMatchObject({ status: 404 });
  });

  test('impide autoasignación, tocar a un administrador y usuarios inexistentes', async () => {
    await expect(access.assignAccess(ADMIN, ADMIN, { role: 'insured' })).rejects.toMatchObject({
      code: 'SELF_ACCESS_CHANGE',
    });
    User.findByPk.mockResolvedValueOnce(user({ role: 'platform_admin' }));
    await expect(access.assignAccess(ADMIN, USER, { role: 'insured' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    User.findByPk.mockResolvedValueOnce(null);
    await expect(access.assignAccess(ADMIN, USER, { role: 'insured' })).rejects.toMatchObject({ status: 404 });
  });

  test('promoción a gestor revoca sesiones; repetir sin cambios no revoca', async () => {
    const target = user();
    User.findByPk.mockResolvedValueOnce(target);
    OrganizationMembership.findOne.mockResolvedValue(null);
    Organization.findByPk.mockResolvedValue(org());
    const promoted = await access.assignAccess(ADMIN, USER, { role: 'insurer_manager', organizationId: ORG });
    expect(promoted).toMatchObject({ role: 'insurer_manager', organizationId: ORG, sessionsRevoked: true });
    expect(AuthSession.update).toHaveBeenCalledTimes(1);

    AuthSession.update.mockClear();
    User.findByPk.mockResolvedValueOnce(user({ role: 'insured' }));
    OrganizationMembership.findOne.mockResolvedValue(null);
    const same = await access.assignAccess(ADMIN, USER, { role: 'insured' });
    expect(same.sessionsRevoked).toBe(false);
    expect(AuthSession.update).not.toHaveBeenCalled();
  });
});
