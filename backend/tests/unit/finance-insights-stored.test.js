// Lo guardado antes de los rótulos en español se muestra sin nombres internos; las cifras no cambian.
const mockView = jest.fn();
jest.mock('../../src/database/models', () => ({ sequelize: { query: jest.fn() } }));
jest.mock('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service', () => ({
  view: (...args) => mockView(...args),
}));
jest.mock('../../src/modules/assistance/assistance.service', () => ({}));
jest.mock('../../src/modules/identity-access/ai-consent.service', () => ({}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({}));
jest.mock('../../src/modules/insurance-intelligence/policy-reader.service', () => ({}));
jest.mock('../../src/modules/claims-tracking/claims.service', () => ({}));
jest.mock('../../src/modules/insurance-intelligence/claim-orientation', () => ({}));
jest.mock('../../src/modules/insurance-intelligence/policy-fallback', () => ({}));

const business = require('../../src/modules/insurance-intelligence/business.service');

const ctx = { userId: 'u', role: 'insured' };

test('el resumen y las observaciones guardados se muestran con rótulos en español', async () => {
  mockView.mockResolvedValue({
    kind: 'financial',
    status: 'ready',
    data: {
      summary: 'El totalOutflow fue 100 y el outOfPocket 50.',
      observations: [{ statement: 'premiums: 40 y out_of_pocket: 50.', source: 'currencies' }],
      metrics: { currencies: [{ currency: 'CRC', totalOutflow: '100.00' }] },
      filters: {},
    },
  });
  const view = await business.financeInsights(ctx, {});
  expect(view.data.summary).toBe('El salida total de dinero fue 100 y el gasto de bolsillo 50.');
  expect(view.data.observations[0].statement).toBe('primas: 40 y gasto de bolsillo: 50.');
  // Las cifras y la estructura de las métricas no se tocan.
  expect(view.data.metrics.currencies[0].totalOutflow).toBe('100.00');
  expect(view.status).toBe('ready');
});

test('sin resultado guardado no inventa datos', async () => {
  mockView.mockResolvedValue({ kind: 'financial', status: 'not_started', data: null });
  await expect(business.financeInsights(ctx, {})).resolves.toMatchObject({ status: 'not_started', data: null });
});
