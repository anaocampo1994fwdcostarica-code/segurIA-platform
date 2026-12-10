// Catálogos y contactos por póliza (HU-33): reglas de entrada, alcance y límite público, sin base.
process.env.RATE_LIMIT_MAX = '10000';

const { Op } = require('sequelize');
const request = require('supertest');
const app = require('../../src/app');
const { AssistanceProvider, CatalogItem } = require('../../src/database/models');
const AppError = require('../../src/shared/errors/AppError');
const { buildAccessContext } = require('../../src/shared/access/access-context');
const assistance = require('../../src/modules/assistance/assistance.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const organizations = require('../../src/modules/organizations/organization.service');
const schema = require('../../src/modules/catalogs/catalog.schema');
const catalogs = require('../../src/modules/catalogs/catalog.service');
const access = require('../../src/modules/catalogs/catalog-access.service');

const ID = '00000000-0000-4000-8000-000000000001';
const ORG = '00000000-0000-4000-8000-00000000000a';
const ctx = (role, organizationId = null) => buildAccessContext({ userId: ID, sessionId: ID, role, organizationId });

describe('entrada', () => {
  test('la creación no acepta organización ni campos de identidad ajenos', () => {
    const base = { code: 'Salud.1', label: ' Salud ' };
    expect(schema.createItem.parse(base)).toEqual({ code: 'salud.1', label: 'Salud', sortOrder: 0 });
    for (const extra of [{ organizationId: ORG }, { catalogCode: 'province' }, { isActive: false }])
      expect(schema.createItem.safeParse({ ...base, ...extra }).success).toBe(false);
    expect(schema.createItem.safeParse({ code: 'con espacio', label: 'x' }).success).toBe(false);
    expect(schema.createItem.safeParse({ ...base, sourceUrl: 'javascript:alert(1)' }).success).toBe(false);
  });

  test('la actualización parcial no rellena valores y exige al menos un cambio', () => {
    expect(schema.updateItem.parse({ isActive: false })).toEqual({ isActive: false });
    expect(schema.updateItem.safeParse({}).success).toBe(false);
    expect(schema.updateItem.safeParse({ code: 'otro' }).success).toBe(false);
  });
});

describe('alcance', () => {
  test('el asegurado no administra catálogos', async () => {
    await expect(catalogs.listManaged(ctx('insured'), 'specialty')).rejects.toMatchObject({ status: 404 });
  });

  test('el gestor no crea en catálogos exclusivamente globales', async () => {
    jest.spyOn(organizations, 'getActiveOrganization').mockResolvedValue({ id: ORG });
    for (const code of schema.GLOBAL_ONLY)
      await expect(
        catalogs.createItem(ctx('insurer_manager', ORG), code, { code: 'x', label: 'x', value: 'x' }),
      ).rejects.toMatchObject({ status: 403, code: 'CATALOG_GLOBAL_ONLY' });
  });

  test('una organización inactiva no aporta elementos de lectura', async () => {
    jest.spyOn(policies, 'listLinkedInsurers').mockResolvedValue([ORG]);
    jest.spyOn(organizations, 'getActiveOrganization').mockResolvedValue(null);
    const findAll = jest.spyOn(CatalogItem, 'findAll').mockResolvedValue([]);
    await access.listVisible(ctx('insured'), 'specialty', {});
    expect(findAll.mock.calls[0][0].where[Op.or]).toEqual([{ organizationId: null }]);
  });

  test('sin sesión no se lee ningún otro catálogo, y la ruta pública se limita', async () => {
    const findAll = jest.spyOn(CatalogItem, 'findAll');
    const statuses = [];
    for (let index = 0; index <= 60; index += 1)
      statuses.push((await request(app).get('/api/public/catalogs/specialty')).status);
    expect(statuses.slice(0, 60)).toEqual(Array(60).fill(404));
    expect(statuses.at(-1)).toBe(429);
    expect(findAll).not.toHaveBeenCalled();
  });
});

describe('contactos de la aseguradora de una póliza', () => {
  test('sin aseguradora registrada no se consulta el directorio', async () => {
    jest.spyOn(policies, 'getOwnPolicyReference').mockResolvedValue({ id: ID, insurerOrganizationId: null });
    const linked = jest.spyOn(policies, 'listLinkedInsurers');
    const providers = jest.spyOn(AssistanceProvider, 'findAll');
    await expect(assistance.contactsForPolicy(ctx('insured'), ID)).resolves.toEqual([]);
    expect(linked).not.toHaveBeenCalled();
    expect(providers).not.toHaveBeenCalled();
  });

  test('póliza ajena: 404; otros roles tampoco', async () => {
    jest
      .spyOn(policies, 'getOwnPolicyReference')
      .mockRejectedValue(new AppError(404, 'NOT_FOUND', 'Recurso no encontrado'));
    await expect(assistance.contactsForPolicy(ctx('insured'), ID)).rejects.toMatchObject({ status: 404 });
    await expect(assistance.contactsForPolicy(ctx('platform_admin'), ID)).rejects.toMatchObject({ status: 404 });
  });
});
