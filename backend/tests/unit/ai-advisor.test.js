// Agentes de cálculo (CostAdvisor, DocumentCheck, FinancialInsights): el resultado lo produce el
// código; el modelo solo explica y no se llama cuando no hay nada que explicar.
const mockInvoke = jest.fn();
const mockRecord = jest.fn(async () => ({ id: 'registro' }));
const mockEvidence = jest.fn();
const mockSummary = jest.fn();

jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({
  assertCanRun: jest.fn(),
  invoke: mockInvoke,
  record: mockRecord,
}));
jest.mock('../../src/modules/insurance-intelligence/evidence', () => ({
  ...jest.requireActual('../../src/modules/insurance-intelligence/evidence'),
  buildEvidence: mockEvidence,
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  getOwnVersion: jest.fn(async () => ({ policyId: 'p', versionId: 'v' })),
  getOwnPolicyReference: jest.fn(async () => ({ activeVersionId: null })),
}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({
  get: jest.fn(async () => ({ policyId: 'p', claimType: 'reimbursement' })),
}));
jest.mock('../../src/modules/insurance-finance/finance.service', () => ({ summary: mockSummary }));
jest.mock('../../src/modules/document-management/document.service', () => ({
  getOwnDocumentMetadata: jest.fn(async () => []),
}));

const advisor = require('../../src/modules/insurance-intelligence/advisor.service');
const AppError = require('../../src/shared/errors/AppError');

const ctx = { userId: 'u' };
const target = { policyId: 'p', versionId: 'v' };
const cost = {
  ...target,
  currency: 'CRC',
  amount: '500000',
  deductible: '100000',
  copayPercent: 20,
  copayFixed: '0',
  limit: null,
  clauseIds: [],
};
const requirement = { ref: 'C1', type: 'clause', id: 'r', title: 'Factura', text: 'Factura original del proveedor.' };
const metrics = {
  policyId: '00000000-0000-4000-8000-000000000009',
  currencies: [{ currency: 'CRC', expenses: '1500.00' }],
  monthly: [{ month: '2026-12', currency: 'CRC', expenses: '1500.00' }],
};
const trace = { agent: 'financial_insights', isSimulated: false, promptVersion: 'v2' };
const failure = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');

beforeEach(() => {
  mockEvidence.mockResolvedValue([]);
  mockSummary.mockResolvedValue(metrics);
});

test('CostAdvisor sin cláusulas que citar no llama al modelo', async () => {
  const reply = await advisor.explainCost(ctx, cost);
  expect(reply).toMatchObject({ status: 'insufficient_info', mode: 'none', explanation: [] });
  expect(reply.calculation.estimatedInsurer).toBe('320000.00');
  expect(mockInvoke).not.toHaveBeenCalled();
});

test('DocumentCheck no inventa requisitos y conserva los faltantes si el proveedor falla', async () => {
  const input = { ...target, procedureType: 'reimbursement', items: [] };
  await expect(advisor.checkDocuments(ctx, input)).resolves.toMatchObject({
    status: 'insufficient_info',
    mode: 'none',
    missing: [],
    notes: [],
  });
  expect(mockInvoke).not.toHaveBeenCalled();

  mockEvidence.mockResolvedValue([requirement]);
  mockInvoke.mockRejectedValueOnce(failure());
  mockRecord.mockClear();
  const degraded = await advisor.checkDocuments(ctx, input);
  expect(degraded).toMatchObject({ status: 'provider_error', mode: 'none', errorCode: 'AI_PROVIDER_ERROR' });
  expect(degraded.missing).toHaveLength(1);
  expect(mockRecord).not.toHaveBeenCalled();

  mockInvoke.mockRejectedValueOnce(new AppError(429, 'AI_QUOTA_EXCEEDED', 'límite'));
  await expect(advisor.checkDocuments(ctx, input)).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
});

test('DocumentCheck de un seguimiento exige una versión vigente', async () => {
  await expect(advisor.checkClaimDocuments(ctx, 'c', [])).rejects.toMatchObject({ code: 'POLICY_VERSION_UNAVAILABLE' });
});

test('FinancialInsights sin movimientos no llama al modelo', async () => {
  mockSummary.mockResolvedValue({ currencies: [], monthly: [] });
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply).toMatchObject({ status: 'insufficient_info', mode: 'none', observations: [] });
  expect(mockInvoke).not.toHaveBeenCalled();
});

test('FinancialInsights no envía identificadores y descarta cifras que no constan', async () => {
  mockInvoke.mockResolvedValueOnce({
    output: { summary: 'Gastos registrados en CRC: 1500.', observations: [] },
    trace,
  });
  await expect(advisor.financialInsights(ctx, {})).resolves.toMatchObject({ status: 'answered', mode: 'live' });
  expect(JSON.stringify(mockInvoke.mock.calls[0][2].sections)).not.toContain(metrics.policyId);

  mockInvoke.mockResolvedValueOnce({
    output: { summary: 'Resumen.', observations: [{ statement: 'Ahorró 999999.', source: 'currencies' }] },
    trace,
  });
  const blocked = await advisor.financialInsights(ctx, {});
  expect(blocked).toMatchObject({ status: 'blocked_by_validator', observations: [] });
});

test('FinancialInsights entrega las métricas aunque el presupuesto esté agotado', async () => {
  mockInvoke.mockRejectedValueOnce(new AppError(429, 'AI_BUDGET_EXHAUSTED', 'Se agotó el presupuesto'));
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply).toMatchObject({ status: 'provider_error', errorCode: 'AI_BUDGET_EXHAUSTED', metrics });
});
