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

test('FinancialInsights reemplaza los nombres internos por sus rótulos y guarda la fuente canónica', async () => {
  mockRun.mockResolvedValueOnce(
    finished({
      summary: 'Su totalOutflow en CRC fue 1500 y el outOfPocket también.',
      observations: [{ statement: 'Los reimbursementsReceived y out_of_pocket constan: 1500.', source: 'por_moneda' }],
    }),
  );
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply.status).toBe('answered');
  expect(reply.summary).toBe('Su salida total de dinero en CRC fue 1500 y el gastos directos también.');
  expect(reply.observations).toEqual([
    { statement: 'Los reembolsos recibidos y gastos directos constan: 1500.', source: 'currencies' },
  ]);
  expect(JSON.stringify([reply.summary, reply.observations])).not.toMatch(
    /totalOutflow|outOfPocket|reimbursementsReceived|out_of_pocket/,
  );
});

test('FinancialInsights descarta una explicación con un identificador técnico que no sabe traducir', async () => {
  mockRun.mockResolvedValueOnce(finished({ summary: 'Revise el campo claimTrackingId: 1500.', observations: [] }));
  await expect(advisor.financialInsights(ctx, {})).resolves.toMatchObject({
    status: 'blocked_by_validator',
    observations: [],
  });
  mockRun.mockResolvedValueOnce(
    finished({ summary: 'Resumen.', observations: [{ statement: 'Vea expense_type: 1500.', source: 'por_mes' }] }),
  );
  await expect(advisor.financialInsights(ctx, {})).resolves.toMatchObject({ status: 'blocked_by_validator' });
});

describe('FinancialInsights: validación de cifras', () => {
  const rich = {
    policyId: '00000000-0000-4000-8000-000000000009',
    currencies: [{ currency: 'CRC', expenses: '1500000.50', premiums: '250000.00', outOfPocket: '40000.00' }],
    monthly: [
      { month: '2026-11', currency: 'CRC', expenses: '700000.00', reimbursementsReceived: '0.00', categories: {} },
      { month: '2026-12', currency: 'CRC', expenses: '800000.50', reimbursementsReceived: '120000.00', categories: {} },
    ],
  };
  const run = async (output) => {
    mockSummary.mockResolvedValue(rich);
    mockRun.mockResolvedValueOnce(finished(output));
    return advisor.financialInsights(ctx, {});
  };
  const answered = (reply) => expect(reply.status).toBe('answered');

  test.each([
    ['₡1 500 000,50', 'con espacios y coma decimal'],
    ['₡1.500.000,50', 'con puntos de miles'],
    ['1500000.50', 'tal cual el indicador'],
    ['₡250 000', 'ceros decimales omitidos'],
    ['250 mil', 'importe hablado'],
    ['₡1,5 millones', 'importe hablado con decimal de millones no coincide: se descarta'],
  ])('el monto %s (%s)', async (amount, why) => {
    const reply = await run({ summary: `Gastó ${amount} en el período.`, observations: [] });
    if (why.includes('se descarta')) expect(reply.status).toBe('blocked_by_validator');
    else answered(reply);
  });

  test('acepta «₡1 500 000,50» igual que «1500000.50» y lo muestra siempre con el formato de pantalla', async () => {
    for (const written of ['1500000.50', '₡1 500 000,50', '₡1.500.000,50']) {
      const reply = await run({ summary: `Gastó ${written} en el período.`, observations: [] });
      expect(reply.status).toBe('answered');
      expect(reply.summary).toBe('Gastó ₡1\u00a0500\u00a0000,50 en el período.');
    }
  });

  test('el formato de pantalla no abre la puerta: porcentaje, suma propia y cifra inventada siguen rechazados', async () => {
    for (const text of [
      'Gastó ₡1 500 000,50 y subió 12 %.',
      'Entre ambos meses suman ₡1 500 001.',
      'Ahorró ₡110 000,00.',
    ]) {
      const reply = await run({ summary: text, observations: [] });
      expect([text, reply.status]).toEqual([text, 'blocked_by_validator']);
    }
  });

  test('una cifra citada con la fuente «equivocada» sí vale: la calculó el código', async () => {
    const reply = await run({
      summary: 'Resumen del período.',
      // El mes de diciembre consta en «por_mes», pero la observación cita «por_moneda».
      observations: [{ statement: 'En diciembre los gastos fueron ₡800 000,50.', source: 'por_moneda' }],
    });
    answered(reply);
    expect(reply.observations[0].source).toBe('currencies');
  });

  test('los conteos que conoce el código (2 meses, 1 moneda) no descartan una explicación correcta', async () => {
    answered(await run({ summary: 'En los 2 meses con movimientos hay 1 moneda: CRC.', observations: [] }));
  });

  test('una cifra inventada, un cálculo propio o un porcentaje se siguen descartando, y el motivo queda guardado', async () => {
    for (const text of ['Ahorró ₡999 999.', 'Subió un 37 % respecto al mes anterior.', 'En total ₡2 000 000.']) {
      mockRecord.mockClear();
      const reply = await run({ summary: text, observations: [] });
      expect(reply.status).toBe('blocked_by_validator');
      expect(reply.summary).toBe('La explicación se descartó porque no coincide con los indicadores.');
      const saved = mockRecord.mock.calls.at(-1)[1].result;
      expect(saved.blocked.number_unsupported).toBe(1);
      expect(saved.blocked.unsupportedNumbers.length).toBeGreaterThan(0);
      // Nunca se guarda el texto generado.
      expect(JSON.stringify(saved)).not.toContain(text);
    }
  });

  test('un monto que consta, mezclado con otro que no, descarta toda la explicación', async () => {
    const reply = await run({ summary: 'Gastó ₡1 500 000,50 y ahorró ₡12 345.', observations: [] });
    expect(reply.status).toBe('blocked_by_validator');
  });
});

test('FinancialInsights entrega las métricas aunque el presupuesto esté agotado', async () => {
  mockRun.mockRejectedValueOnce(new AppError(429, 'AI_BUDGET_EXHAUSTED', 'Se agotó el presupuesto'));
  const reply = await advisor.financialInsights(ctx, {});
  expect(reply).toMatchObject({ status: 'provider_error', errorCode: 'AI_BUDGET_EXHAUSTED', metrics });
});
