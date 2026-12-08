// Presupuesto y cuota sin PostgreSQL: aritmética y decisiones. La atomicidad real se prueba en
// tests/integration/ai-budget.test.js.
process.env.AI_BUDGET_USD = '0.10';
process.env.AI_DAILY_LIMIT = '2';

const mockQuery = jest.fn();
jest.mock('../../src/database/models', () => ({
  sequelize: { query: mockQuery, transaction: async (fn) => fn('tx') },
}));

const pricing = require('../../src/config/ai-pricing');
const budget = require('../../src/modules/insurance-intelligence/budget.service');
const quota = require('../../src/modules/insurance-intelligence/quota.service');

const request = { operationId: 'o', attempt: 1, agent: 'coverage_ai', model: 'deepseek-flash', thinking: true };
const reservation = { id: 'r', model: 'deepseek-flash', amountNano: 5000n };
const replacements = (call) => mockQuery.mock.calls[call][1].replacements;

beforeEach(() => mockQuery.mockReset());

test('aritmética exacta en nano-USD', () => {
  expect(pricing.usdToNano('0.10')).toBe(100_000_000n);
  expect(pricing.usdToNano('12.000000001')).toBe(12_000_000_001n);
  expect(pricing.estimateNano('deepseek-flash', { inputTokens: 1000, maxTokens: 2000 })).toBe(2_700_000n);
  expect(pricing.inputTokenBound('á', 'b')).toBe(259);
  const usage = { prompt_tokens: 100, prompt_cache_hit_tokens: 40, completion_tokens: 10 };
  expect(pricing.costNano('deepseek-flash', usage)).toBe(40n * 6n + 60n * 300n + 10n * 1200n);
  expect(pricing.costNano('deepseek-flash', { ...usage, prompt_cache_hit_tokens: 999 })).toBe(42_000n);
  expect(pricing.costNano('deepseek-flash', { prompt_tokens: 1.5, completion_tokens: 1 })).toBeNull();
  expect(pricing.costNano('deepseek-flash', undefined)).toBeNull();
});

test('reserva el costo estimado antes de llamar', async () => {
  mockQuery.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([{ id: 'r' }]);
  await expect(budget.reserve({ ...request, amountNano: 5000n })).resolves.toMatchObject({ id: 'r' });
  expect(replacements(0)).toEqual({ amount: '5000', limit: '100000000' });
});

test('sin saldo suficiente rechaza y no anota ningún intento', async () => {
  mockQuery.mockResolvedValueOnce([]);
  await expect(budget.reserve({ ...request, amountNano: 5000n })).rejects.toMatchObject({
    status: 429,
    code: 'AI_BUDGET_EXHAUSTED',
  });
  expect(mockQuery).toHaveBeenCalledTimes(1);
});

test.each([
  ['consumo informado', 'settled', { prompt_tokens: 10, completion_tokens: 1 }, 'settled', '4200', '-800'],
  ['consumo ilegible', 'settled', {}, 'uncertain', '5000', '0'],
  ['resultado incierto', 'uncertain', undefined, 'uncertain', '5000', '0'],
  ['rechazo no facturado', 'released', undefined, 'released', '0', '-5000'],
])('liquidación con %s', async (_name, status, usage, final, charged, delta) => {
  mockQuery.mockResolvedValueOnce([{ reserved: '5000' }]).mockResolvedValueOnce([{ id: 1 }]);
  await budget.settle(reservation, { status, outcome: 'ok', usage });
  expect(replacements(0)).toMatchObject({ final, charged });
  expect(replacements(1)).toEqual({ delta });
});

test('liquidar dos veces no ajusta el saldo dos veces', async () => {
  mockQuery.mockResolvedValueOnce([]);
  await budget.settle(reservation, { status: 'released', outcome: 'http_401' });
  expect(mockQuery).toHaveBeenCalledTimes(1);
});

test('informa si queda saldo para una consulta corta', async () => {
  mockQuery.mockResolvedValueOnce([{ committed: '0' }]);
  await expect(budget.hasFunds()).resolves.toBe(true);
  mockQuery.mockResolvedValueOnce([{ committed: '99999999' }]);
  await expect(budget.hasFunds()).resolves.toBe(false);
});

test('cuota: consume bajo candado y rechaza al llegar al límite', async () => {
  const ctx = { userId: 'u' };
  mockQuery
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ total: 1 }])
    .mockResolvedValueOnce([{ id: 'q' }]);
  await quota.consume(ctx);
  expect(mockQuery.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
  expect(mockQuery.mock.calls.at(-1)[0]).toContain('INSERT INTO ai_quota_usage');

  mockQuery.mockReset();
  mockQuery.mockResolvedValue([{ total: 2 }]);
  await expect(quota.consume(ctx)).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED' });
  expect(mockQuery.mock.calls.some(([sql]) => sql.includes('INSERT'))).toBe(false);
  await expect(quota.assertAvailable(ctx)).rejects.toMatchObject({ status: 429 });
  mockQuery.mockResolvedValue([{ total: 0 }]);
  await expect(quota.assertAvailable(ctx)).resolves.toBeUndefined();
});
