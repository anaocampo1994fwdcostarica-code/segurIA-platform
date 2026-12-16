// Regresión demo: las tablas viven en el esquema `seguria` (search_path del rol), no en `public`.
// `describeTable` de Sequelize busca en `public` y lanzaba "No description found", lo que rompía
// /api/assistance y /api/providers en Render aunque las columnas existieran.
const mockQuery = jest.fn();
const mockDescribeTable = jest.fn(async () => {
  throw new Error('No description found for "assistance_providers" table.');
});

jest.mock('../../src/database/models', () => ({
  AssistanceContact: { findAll: jest.fn() },
  AssistanceProvider: {
    findAll: jest.fn(),
    rawAttributes: { id: {}, name: {}, policyType: {}, details: {} },
    sequelize: {
      query: (...args) => mockQuery(...args),
      getQueryInterface: () => ({ describeTable: mockDescribeTable }),
    },
  },
  sequelize: { query: jest.fn() },
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  list: jest.fn(),
  listLinkedInsurers: jest.fn(),
}));
jest.mock('../../src/modules/knowledge/knowledge.service', () => ({ listVisible: jest.fn() }));
jest.mock('../../src/modules/organizations/organization.service', () => ({ getActiveOrganization: jest.fn() }));

const models = require('../../src/database/models');
const policies = require('../../src/modules/insurance-policies/policy.service');
const organizations = require('../../src/modules/organizations/organization.service');
const assistance = require('../../src/modules/assistance/assistance.service');

const insured = { userId: 'user-a', role: 'insured' };

beforeEach(() => {
  jest.clearAllMocks();
  policies.list.mockResolvedValue([{ policyType: 'medical', insurerOrganizationId: 'org-a' }]);
  policies.listLinkedInsurers.mockResolvedValue(['org-a']);
  organizations.getActiveOrganization.mockResolvedValue({ id: 'org-a', name: 'Org', isActive: true });
  models.AssistanceProvider.findAll.mockResolvedValue([]);
});

describe('detección de columnas de proveedores', () => {
  test('consulta el esquema activo y no depende de describeTable', async () => {
    mockQuery.mockResolvedValue([{ column_name: 'policy_type' }, { column_name: 'details' }]);
    await expect(assistance.listPublicProviders(insured, { policyType: 'medical' })).resolves.toEqual([]);
    expect(mockDescribeTable).not.toHaveBeenCalled();
    expect(mockQuery.mock.calls[0][0]).toMatch(/current_schema\(\)/);
  });

  test('con la migración pendiente responde 503 PROVIDER_SCHEMA_PENDING y no un error genérico', async () => {
    mockQuery.mockResolvedValue([{ column_name: 'id' }]);
    await expect(assistance.listPublicProviders(insured, { policyType: 'medical' })).rejects.toMatchObject({
      status: 503,
      code: 'PROVIDER_SCHEMA_PENDING',
    });
  });

  test('sin ramo funciona con el esquema anterior a la migración', async () => {
    mockQuery.mockResolvedValue([{ column_name: 'id' }]);
    await expect(assistance.listPublicProviders(insured, {})).resolves.toEqual([]);
  });
});
