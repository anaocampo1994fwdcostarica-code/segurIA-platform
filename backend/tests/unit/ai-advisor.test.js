// Agentes de cálculo (CostAdvisor, DocumentCheck, FinancialInsights): el resultado lo produce el
// código; el modelo solo explica y no se llama cuando no hay nada que explicar.
const mockRun = jest.fn();
const mockRecord = jest.fn(async () => ({ id: 'registro' }));
const mockClauses = jest.fn();
const mockSummary = jest.fn();

jest.mock('../../src/modules/insurance-intelligence/interaction.service', () => ({
  assertCanRun: jest.fn(),
  record: mockRecord,
  recordFailure: jest.fn(),
}));
// El bucle se prueba aparte (agent-runtime); aquí, lo que el código decide alrededor.
jest.mock('../../src/modules/insurance-intelligence/agents/runtime', () => ({ runAgent: mockRun }));
jest.mock('../../src/modules/insurance-intelligence/agents/sources', () => ({
  confirmedClauses: mockClauses,
  searchClauses: mockClauses,
}));
jest.mock('../../src/modules/insurance-intelligence/agents/memory-policies', () => ({ remember: jest.fn() }));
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
const finished = (output) => ({
  kind: 'final',
  output,
  run: {
    id: 'ejecucion',
    mode: 'live',
    usage: {},
    state: { facts: {}, actions: [], evidence: { all: () => [] } },
  },
});
const failure = () => new AppError(502, 'AI_PROVIDER_ERROR', 'El proveedor de IA no respondió correctamente');

beforeEach(() => {
  mockRun.mockReset();
  mockClauses.mockResolvedValue([]);
  mockSummary.mockResolvedValue(metrics);
});

test('CostAdvisor sin cláusulas que citar no llama al modelo', async () => {
  const reply = await advisor.explainCost(ctx, cost);
  expect(reply).toMatchObject({ status: 'insufficient_info', mode: 'none', explanation: [] });
  expect(reply.calculation.estimatedInsurer).toBe('320000.00');
  expect(mockRun).not.toHaveBeenCalled();
});

test('DocumentCheck no inventa requisitos y conserva los faltantes si el proveedor falla', async () => {
  const input = { ...target, procedureType: 'reimbursement', items: [] };
  await expect(advisor.checkDocuments(ctx, input)).resolves.toMatchObject({
    status: 'insufficient_info',
    mode: 'none',
    missing: [],
    notes: [],
  });
  expect(mockRun).not.toHaveBeenCalled();

  mockClauses.mockResolvedValue([requirement]);
  mockRun.mockRejectedValueOnce(failure());
  mockRecord.mockClear();
  const degraded = await advisor.checkDocuments(ctx, input);
  expect(degraded).toMatchObject({ status: 'provider_error', mode: 'none', errorCode: 'AI_PROVIDER_ERROR' });
  expect(degraded.missing).toHaveLength(1);
  expect(mockRecord).not.toHaveBeenCalled();

  mockRun.mockRejectedValueOnce(new AppError(429, 'AI_QUOTA_EXCEEDED', 'límite'));
  await expect(advisor.checkDocuments(ctx, input)).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
});

test('DocumentCheck de un seguimiento exige una versión vigente', async () => {
  await expect(advisor.checkClaimDocuments(ctx, 'c', [])).rejects.toMatchObject({ code: 'POLICY_VERSION_UNAVAILABLE' });
});

test('FinancialInsights sin movimientos no llama al modelo', async () => {
  mockSummary.mockResolvedValue({ currencies: [], monthly: [] });
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply).toMatchObject({ status: 'insufficient_info', mode: 'none', observations: [] });
  expect(mockRun).not.toHaveBeenCalled();
});

test('FinancialInsights no envía identificadores y descarta cifras que no constan', async () => {
  mockRun.mockResolvedValueOnce(finished({ summary: 'Gastos registrados en CRC: 1500.', observations: [] }));
  await expect(advisor.financialInsights(ctx, {})).resolves.toMatchObject({ status: 'answered', mode: 'live' });
  expect(JSON.stringify(mockRun.mock.calls[0][0].objective)).not.toContain(metrics.policyId);

  mockRun.mockResolvedValueOnce(
    finished({ summary: 'Resumen.', observations: [{ statement: 'Ahorró 999999.', source: 'currencies' }] }),
  );
  const blocked = await advisor.financialInsights(ctx, {});
  expect(blocked).toMatchObject({ status: 'blocked_by_validator', observations: [] });
});

test('FinancialInsights entrega las métricas aunque el presupuesto esté agotado', async () => {
  mockRun.mockRejectedValueOnce(new AppError(429, 'AI_BUDGET_EXHAUSTED', 'Se agotó el presupuesto'));
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply).toMatchObject({ status: 'provider_error', errorCode: 'AI_BUDGET_EXHAUSTED', metrics });
});
