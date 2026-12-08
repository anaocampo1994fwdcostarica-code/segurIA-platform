jest.mock('../../src/database/models', () => ({ sequelize: { query: jest.fn() } }));
jest.mock('../../src/modules/organizations/organization.service', () => ({ getOrganizationStatusCounts: jest.fn() }));
jest.mock('../../src/modules/identity-access/access-assignment.service', () => ({
  getPlatformAccountCounts: jest.fn(),
}));
jest.mock('../../src/modules/identity-access/privacy.service', () => ({ getAdminRequestStatusCounts: jest.fn() }));
jest.mock('../../src/modules/notifications/automation-runs.service', () => ({
  getStatus: jest.fn().mockResolvedValue('last_run_succeeded'),
}));

const { sequelize } = require('../../src/database/models');
const organizations = require('../../src/modules/organizations/organization.service');
const access = require('../../src/modules/identity-access/access-assignment.service');
const privacy = require('../../src/modules/identity-access/privacy.service');
const { getSystemOverview } = require('../../src/modules/platform-administration/platform.service');

describe('M15: resumen de plataforma', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    organizations.getOrganizationStatusCounts.mockResolvedValue({ true: 2 });
    access.getPlatformAccountCounts.mockResolvedValue({ byRole: { insured: 10 }, byStatus: { active: 10 } });
    privacy.getAdminRequestStatusCounts.mockResolvedValue({ received: 1 });
    sequelize.query.mockImplementation((sql) => {
      if (sql.startsWith('SELECT 1')) return Promise.resolve([{ available: 1 }]);
      if (sql.includes('ai_budget')) return Promise.resolve([{ committed: '1500000000' }]);
      return Promise.resolve([{ total: 3, charged: '1500000000' }]);
    });
  });

  test('solo presenta agregados, estados de integración y consumo no identificable', async () => {
    const result = await getSystemOverview({ role: 'platform_admin', userId: 'admin-id' });
    expect(result.users.byRole).toEqual({ insured: 10 });
    expect(result.services).toMatchObject({ database: 'available', n8n: 'last_run_succeeded' });
    expect(result.aiConsumption).toMatchObject({ committedUsd: '1.500000000', attempts: 3 });
    expect(result.audit.available).toBe(false);
    const json = JSON.stringify(result).toLowerCase();
    expect(json).not.toContain('api_key');
    expect(json).not.toContain('password');
    expect(json).not.toContain('conversation');
  });
});
