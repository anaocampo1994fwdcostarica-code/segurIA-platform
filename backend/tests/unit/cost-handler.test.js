// Manejador de CostAdvisor del motor de agentes (ADR 0034). La estimación genérica por HTTP se retiró;
// el manejador sigue siendo parte del motor y se prueba directamente, sin base de datos ni proveedor.
const mockGetOwnVersion = jest.fn();
const mockConfirmedClauses = jest.fn();
const mockExplainCost = jest.fn();
const mockRecordNoCall = jest.fn();
const mockRecordDegraded = jest.fn();

jest.mock('../../src/modules/insurance-policies/policy.service', () => ({ getOwnVersion: mockGetOwnVersion }));
jest.mock('../../src/modules/insurance-intelligence/agents/sources', () => ({
  confirmedClauses: mockConfirmedClauses,
}));
jest.mock('../../src/modules/insurance-intelligence/advisor.service', () => ({ explainCost: mockExplainCost }));
jest.mock('../../src/modules/insurance-intelligence/orchestration/handlers/common', () => ({
  recordNoCall: mockRecordNoCall,
  recordDegraded: mockRecordDegraded,
}));

const handler = require('../../src/modules/insurance-intelligence/orchestration/handlers/cost.handler');

const ctx = Object.freeze({ userId: 'titular', role: 'insured' });
const version = { policyId: 'p', versionId: 'v' };
const estimate = { amount: '35000', currency: 'CRC', scenario: 'Consulta general en red' };
const clause = (clauseType, quote, amount = null, currency = 'CRC') => ({
  id: `${clauseType}-${quote.length}`,
  clauseType,
  quote,
  amount,
  currency,
});
const complete = [
  clause('deductible', 'Deducible anual local ₡75.000', '75000.00'),
  clause('copay', 'Consulta general en red Copago fijo de ₡5.000', '5000.00'),
  clause('limit', 'Máximo anual por asegurado ₡50.000.000', '50000000.00'),
];

beforeEach(() => {
  jest.resetAllMocks();
  mockGetOwnVersion.mockResolvedValue(version);
  mockRecordNoCall.mockResolvedValue({ id: 'interaccion-1' });
  mockRecordDegraded.mockResolvedValue({ id: 'interaccion-2' });
});

describe('plan', () => {
  test('sin cláusulas vigentes no hay nada que calcular', async () => {
    mockConfirmedClauses.mockResolvedValue([]);
    const plan = await handler.plan(ctx, { policyId: 'p', versionId: 'v', estimate });
    expect(plan.skip).toBe('NO_SOURCES');
    expect(plan.subject).toMatchObject({ type: 'policy', policyId: 'p', versionId: 'v' });
  });

  test('con deducible, copago y límite documentados se llama al modelo', async () => {
    mockConfirmedClauses.mockResolvedValue(complete);
    const plan = await handler.plan(ctx, { policyId: 'p', versionId: 'v', estimate });
    expect(plan).toMatchObject({ skip: null, noCall: false, context: { missing: [] } });
    expect(plan.context.parameters).toMatchObject({
      deductible: '75000.00',
      copayFixed: '5000.00',
      limit: '50000000.00',
    });
  });

  test('con parámetros faltantes no se llama al modelo y se piden los datos', async () => {
    mockConfirmedClauses.mockResolvedValue([complete[0]]);
    const plan = await handler.plan(ctx, { policyId: 'p', versionId: 'v', estimate });
    expect(plan.noCall).toBe(true);
    expect(plan.context.missing).toEqual(['copay', 'limit']);
  });

  test('la huella cambia con el importe y no con el escenario escrito distinto de mayúsculas', async () => {
    mockConfirmedClauses.mockResolvedValue(complete);
    const a = await handler.plan(ctx, { policyId: 'p', versionId: 'v', estimate });
    const b = await handler.plan(ctx, {
      policyId: 'p',
      versionId: 'v',
      estimate: { ...estimate, scenario: ' CONSULTA general en red ' },
    });
    const c = await handler.plan(ctx, { policyId: 'p', versionId: 'v', estimate: { ...estimate, amount: '40000' } });
    expect(b.subject.key).toBe(a.subject.key);
    expect(c.subject.key).not.toBe(a.subject.key);
  });
});

describe('execute', () => {
  const payload = { policyId: 'p', estimate };

  test('sin datos suficientes registra una respuesta sin llamada y lista lo que falta', async () => {
    const plan = { subject: { versionId: 'v' }, noCall: true, context: { parameters: {}, missing: ['copay'] } };
    const result = await handler.execute(ctx, payload, plan);
    expect(mockExplainCost).not.toHaveBeenCalled();
    expect(mockRecordNoCall).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        agent: 'cost_advisor',
        status: 'insufficient_info',
        result: expect.objectContaining({ calculation: null, explanation: null, missingParameters: ['copay'] }),
      }),
    );
    expect(result).toEqual({ interactionId: 'interaccion-1', runId: null, status: 'insufficient_info', mode: 'none' });
  });

  test('con datos completos pide la explicación con los parámetros de la póliza', async () => {
    mockExplainCost.mockResolvedValue({ interactionId: 'i-9', runId: 'r-9', status: 'answered', mode: 'live' });
    const parameters = { deductible: '75000.00', copayPercent: null, copayFixed: '5000.00', limit: '50000000.00' };
    const plan = { subject: { versionId: 'v' }, noCall: false, context: { parameters, missing: [] } };
    const result = await handler.execute(ctx, payload, plan);
    expect(mockExplainCost).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        amount: '35000.00',
        currency: 'CRC',
        deductible: '75000.00',
        copayFixed: '5000.00',
        copayPercent: 0,
      }),
    );
    expect(result).toEqual({ interactionId: 'i-9', runId: 'r-9', status: 'answered', mode: 'live' });
  });

  test('si el proveedor falla se conserva el cálculo sin explicación', async () => {
    const calculation = { patientPays: '5000.00' };
    mockExplainCost.mockResolvedValue({ status: 'provider_error', errorCode: 'AI_PROVIDER_ERROR', calculation });
    const plan = { subject: { versionId: 'v' }, noCall: false, context: { parameters: {}, missing: [] } };
    const result = await handler.execute(ctx, payload, plan);
    expect(mockRecordDegraded).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        errorCode: 'AI_PROVIDER_ERROR',
        result: expect.objectContaining({ calculation, explanation: null }),
      }),
    );
    expect(result).toMatchObject({ status: 'provider_error', mode: 'none', errorCode: 'AI_PROVIDER_ERROR' });
  });
});
