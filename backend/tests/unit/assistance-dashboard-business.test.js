jest.mock('../../src/database/models', () => ({
  AssistanceContact: { findAll: jest.fn(), findOne: jest.fn(), create: jest.fn() },
  AssistanceProvider: {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    rawAttributes: {},
    // El servicio comprueba si la migración del ramo ya está aplicada.
    sequelize: { query: async () => [{ column_name: 'policy_type' }, { column_name: 'details' }] },
  },
  sequelize: { query: jest.fn() },
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  list: jest.fn(),
  listLinkedInsurers: jest.fn(),
  listProducts: jest.fn(),
}));
jest.mock('../../src/modules/document-management/document.service', () => ({ list: jest.fn() }));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({ list: jest.fn(), countByStatus: jest.fn() }));
jest.mock('../../src/modules/document-management/document-library.service', () => ({ count: jest.fn() }));
jest.mock('../../src/modules/insurance-finance/finance.service', () => ({
  summary: jest.fn(),
  dashboardMedicalExpenses: jest.fn(),
}));
jest.mock('../../src/modules/knowledge/knowledge.service', () => ({ listVisible: jest.fn(), listManaged: jest.fn() }));
jest.mock('../../src/modules/organizations/organization.service', () => ({ getActiveOrganization: jest.fn() }));
jest.mock('../../src/modules/assistance/assistance.service', () => ({
  ...jest.requireActual('../../src/modules/assistance/assistance.service'),
  listManaged: jest.fn(),
}));

const { Op } = require('sequelize');
const models = require('../../src/database/models');
const policies = require('../../src/modules/insurance-policies/policy.service');
const documents = require('../../src/modules/document-management/document.service');
const claims = require('../../src/modules/claims-tracking/claims.service');
const library = require('../../src/modules/document-management/document-library.service');
const finance = require('../../src/modules/insurance-finance/finance.service');
const knowledge = require('../../src/modules/knowledge/knowledge.service');
const organizations = require('../../src/modules/organizations/organization.service');
const assistance = require('../../src/modules/assistance/assistance.service');
const { getInsuredDashboard } = require('../../src/modules/dashboard/dashboard.service');
const { getBusinessDashboard } = require('../../src/modules/organizations/business.service');

const insured = { userId: 'user-a', role: 'insured' };
const manager = { userId: 'manager-a', role: 'insurer_manager', organizationId: 'org-a' };

beforeEach(() => {
  jest.clearAllMocks();
  organizations.getActiveOrganization.mockResolvedValue({ id: 'org-a', name: 'Org', isActive: true });
  library.count.mockResolvedValue(3);
  claims.countByStatus.mockResolvedValue({ total: 1, byStatus: { in_review: 1 } });
});

describe('M06/M11: asistencia y directorio', () => {
  test('solo incluye nombres de las organizaciones vinculadas y no consulta una solicitada ajena', async () => {
    policies.listLinkedInsurers.mockResolvedValue(['org-a']);
    models.AssistanceProvider.findAll.mockResolvedValue([{ id: 'provider-a', organizationId: 'org-a', contacts: [] }]);
    const rows = await assistance.listPublicProviders(insured);
    expect(rows[0]).toMatchObject({ organizationId: 'org-a', organizationName: 'Org' });
    jest.clearAllMocks();
    policies.listLinkedInsurers.mockResolvedValue(['org-a']);
    await expect(assistance.listPublicProviders(insured, { organizationId: 'org-b' })).resolves.toEqual([]);
    expect(models.AssistanceProvider.findAll).not.toHaveBeenCalled();
    expect(organizations.getActiveOrganization).not.toHaveBeenCalled();
  });
  test('sin organizaciones vinculadas no consulta ni revela proveedores', async () => {
    policies.listLinkedInsurers.mockResolvedValue([]);
    await expect(assistance.listPublicProviders(insured)).resolves.toEqual([]);
    expect(models.AssistanceProvider.findAll).not.toHaveBeenCalled();
  });

  test('el directorio público queda limitado a organizaciones vinculadas y fuentes vigentes', async () => {
    policies.listLinkedInsurers.mockResolvedValue(['org-a']);
    models.AssistanceProvider.findAll.mockResolvedValue([]);
    await assistance.listPublicProviders(insured, { q: 'clínica', category: 'medical' });
    const { where } = models.AssistanceProvider.findAll.mock.calls[0][0];
    expect(where.organizationId[Op.in]).toEqual(['org-a']);
    expect(where).toMatchObject({ status: 'active', visibility: 'insured', category: 'medical' });
    expect(where[Op.and]).toEqual(expect.any(Array));
  });

  test('asistencia destaca 911, usa Knowledge publicado y nunca ejecuta IA', async () => {
    policies.list.mockResolvedValue([
      { id: 'policy-a', policyType: 'auto', insurerName: 'Aseguradora de prueba', status: 'active' },
    ]);
    policies.listLinkedInsurers.mockResolvedValue([]);
    knowledge.listVisible.mockImplementation(async (_ctx, { policyType }) =>
      policyType === 'auto'
        ? [
            {
              id: 'guide-a',
              articleType: 'procedure',
              title: 'Guía institucional',
              source: { name: 'Fuente', verifiedAt: '2026-12-01' },
            },
          ]
        : [],
    );
    const result = await assistance.getAssistanceOverview(insured, { policyType: 'auto' });
    expect(result.emergency.number).toBe('911');
    expect(result.guides.map(({ id }) => id)).toEqual(['guide-a']);
    expect(result.policies).toHaveLength(1);
  });

  test('una aseguradora desactivada deja de publicar su directorio', async () => {
    policies.listLinkedInsurers.mockResolvedValue(['org-a']);
    organizations.getActiveOrganization.mockResolvedValue(null);
    await expect(assistance.listPublicProviders(insured)).resolves.toEqual([]);
    expect(models.AssistanceProvider.findAll).not.toHaveBeenCalled();
  });

  test('un cambio que viola la vigencia o deja sin medio de contacto responde 400', async () => {
    const update = jest.fn();
    models.AssistanceProvider.findOne.mockResolvedValue({
      get: () => ({ effectiveFrom: '2026-12-01', effectiveUntil: null }),
      update,
    });
    models.AssistanceContact.findOne.mockResolvedValue({ get: () => ({ phone: '555-0100', email: null }), update });
    await expect(
      assistance.updateProvider(manager, 'provider-a', { effectiveUntil: '2026-11-01' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(assistance.updateContact(manager, 'provider-a', 'contact-a', { phone: null })).rejects.toMatchObject({
      status: 400,
    });
    expect(update).not.toHaveBeenCalled();
  });

  test('gestor no puede cambiar proveedores de otra organización', async () => {
    models.AssistanceProvider.findOne.mockResolvedValue(null);
    await expect(assistance.updateProvider(manager, 'provider-b', { status: 'inactive' })).rejects.toMatchObject({
      status: 404,
    });
    expect(models.AssistanceProvider.findOne).toHaveBeenCalledWith({
      where: { id: 'provider-b', organizationId: 'org-a' },
    });
  });

  test('la identidad del origen y la persona que confirma fuente se toman del modelo y sesión', async () => {
    const row = { id: 'provider-a', organizationId: 'org-a', dataOrigin: 'synthetic', name: 'Prueba', contacts: [] };
    models.AssistanceProvider.create.mockResolvedValue(row);
    await assistance.createProvider(manager, {
      name: 'Prueba',
      dataOrigin: 'synthetic',
      sourceName: 'Fuente test',
      verificationConfirmed: true,
    });
    expect(models.AssistanceProvider.create).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a', dataOrigin: 'synthetic', verifiedByUserId: 'manager-a' }),
    );
    expect(models.AssistanceProvider.create.mock.calls[0][0]).not.toHaveProperty('verificationConfirmed');
  });
});

describe('M01: dashboard de solo lectura', () => {
  beforeEach(() => finance.dashboardMedicalExpenses.mockResolvedValue([]));

  test('cuenta el PDF de cada póliza propia como documento guardado', async () => {
    policies.list.mockResolvedValue([
      { id: 'p1', currentVersion: { status: 'active', document: { id: 'd1' } } },
      { id: 'p2', currentVersion: null },
    ]);
    documents.list.mockResolvedValue([]);
    claims.list.mockResolvedValue([]);
    finance.summary.mockResolvedValue({ currencies: [] });
    const result = await getInsuredDashboard(insured, new Date('2026-12-07T12:00:00.000Z'));
    expect(result.library).toEqual({ total: 3, policyDocuments: 1 });
  });

  test('compone los servicios autorizados, separa finanzas y no invoca agentes', async () => {
    const now = new Date('2026-12-07T12:00:00.000Z');
    policies.list.mockResolvedValue([
      {
        id: 'p1',
        policyType: 'medical',
        status: 'active',
        insurerName: 'Altura',
        currentVersion: { status: 'active' },
        renewalDate: '2026-12-20',
      },
    ]);
    documents.list.mockResolvedValue([{ id: 'd1' }]);
    claims.list.mockResolvedValue([
      { id: 'c1', status: 'in_review', nextDeadline: '2026-12-12', title: 'Seguimiento', currency: 'CRC' },
    ]);
    finance.summary.mockResolvedValue({
      currencies: [
        { currency: 'CRC', expenses: '10.00' },
        { currency: 'USD', expenses: '2.00' },
      ],
    });
    const result = await getInsuredDashboard(insured, now);
    expect(result.policies).toMatchObject({ active: 1, total: 1 });
    expect(result.policies.upcomingRenewals[0]).toMatchObject({ id: 'p1', daysRemaining: 13, status: 'active' });
    expect(result.documents.total).toBe(1);
    expect(result.library).toMatchObject({ total: 3 });
    expect(result.library.policyDocuments).toBe(0);
    expect(result.claimsOverview).toEqual({ total: 1, byStatus: { in_review: 1 } });
    expect(result.claims.upcomingDeadlines).toHaveLength(1);
    expect(result.quickLinks).toHaveLength(8);
    expect(result).not.toHaveProperty('notifications');
    expect(result.finance.currencies.map((item) => item.currency)).toEqual(['CRC', 'USD']);
    expect(result.ai.automaticRequests).toBe(false);
    expect(finance.summary).toHaveBeenCalledWith(insured);
  });

  test('suma al gasto de los trámites el gasto médico propio de «Mis finanzas» y no toca el resto', async () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    policies.list.mockResolvedValue([]);
    documents.list.mockResolvedValue([]);
    claims.list.mockResolvedValue([]);
    const claimSpend = [
      { currency: 'CRC', providerPaid: '45000.00', approvedPending: '1000.00', approvedWithoutAmount: 0 },
    ];
    finance.summary.mockResolvedValue({
      currencies: [{ currency: 'CRC', expenses: '110000.00', reimbursementsReceived: '0.00' }],
      claimSpend,
      claimSpendMonthly: [{ month: '2026-12', currency: 'CRC', providerPaid: '45000.00', outOfPocket: '0.00' }],
      monthly: [],
    });
    finance.dashboardMedicalExpenses.mockResolvedValue([{ month: '2026-12', currency: 'CRC', total: '65000.00' }]);
    const result = await getInsuredDashboard(insured, now);
    expect(finance.dashboardMedicalExpenses).toHaveBeenCalledWith(insured);
    expect(result.finance.claimSpend[0]).toMatchObject({
      currency: 'CRC',
      providerPaid: '110000.00',
      approvedPending: '1000.00',
    });
    expect(result.finance.claimSpendMonthly).toEqual([
      { month: '2026-12', currency: 'CRC', providerPaid: '110000.00', outOfPocket: '65000.00' },
    ]);
    // Lo mostrado en «Mis finanzas» (currencies) no cambia.
    expect(result.finance.currencies[0].expenses).toBe('110000.00');
    // El resumen original no se modifica.
    expect(claimSpend[0].providerPaid).toBe('45000.00');
  });

  test('excluye pólizas vencidas y usa endDate cuando falta renewalDate', async () => {
    const now = new Date('2026-12-07T12:00:00.000Z');
    policies.list.mockResolvedValue([
      { id: 'expired', status: 'active', endDate: '2026-12-06', currentVersion: { status: 'active' } },
      {
        id: 'ending',
        policyType: 'medical',
        status: 'active',
        endDate: '2026-12-10',
        renewalDate: null,
        currentVersion: { status: 'active' },
      },
      { id: 'no-date', status: 'active', endDate: null, renewalDate: null, currentVersion: { status: 'active' } },
    ]);
    documents.list.mockResolvedValue([]);
    claims.list.mockResolvedValue([]);
    finance.summary.mockResolvedValue({ currencies: [] });
    const result = await getInsuredDashboard(insured, now);
    expect(result.policies.active).toBe(2);
    expect(result.policies.missingRenewalDate).toBe(1);
    expect(result.policies.upcomingRenewals).toMatchObject([
      { id: 'ending', renewalDate: '2026-12-10', daysRemaining: 3, status: 'active' },
    ]);
    expect(result.policies.upcomingRenewals.some(({ id }) => id === 'expired')).toBe(false);
  });
});

describe('M14: agregados Business', () => {
  test('suprime estadísticas por debajo de cinco titulares', async () => {
    organizations.getActiveOrganization.mockResolvedValue({ id: 'org-a', name: 'Org', isActive: true });
    policies.listProducts.mockResolvedValue([]);
    assistance.listManaged.mockResolvedValue([]);
    knowledge.listManaged.mockResolvedValue([]);
    models.sequelize.query.mockResolvedValue([{ insured_count: 4, policy_count: 8 }]);
    const result = await getBusinessDashboard(manager);
    expect(result.statistics.available).toBe(false);
    expect(result.statistics).not.toHaveProperty('insuredCount');
    expect(result).not.toHaveProperty('policies');
    expect(models.sequelize.query.mock.calls[0][1].replacements.organizationId).toBe('org-a');
  });

  test('publica solo conteos agregados cuando se alcanza la cohorte mínima', async () => {
    organizations.getActiveOrganization.mockResolvedValue({ id: 'org-a', name: 'Org', isActive: true });
    policies.listProducts.mockResolvedValue([]);
    assistance.listManaged.mockResolvedValue([]);
    knowledge.listManaged.mockResolvedValue([]);
    models.sequelize.query.mockResolvedValue([{ insured_count: 5, policy_count: 9 }]);
    const result = await getBusinessDashboard(manager);
    expect(result.statistics).toMatchObject({ available: true, insuredCount: 5, policyCount: 9, minimumCohort: 5 });
    expect(JSON.stringify(result)).not.toContain('ownerUserId');
  });
});
