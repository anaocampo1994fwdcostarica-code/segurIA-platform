// El presupuesto de esta base descuenta el gasto de otras bases anotado en el libro local
// (evals/.gasto-real.json), de modo que usar otra base no permita superar el total autorizado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ledger = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-ledger-')), 'gasto.json');
process.env.AI_BUDGET_USD = '0.10';
process.env.AI_EXTERNAL_LEDGER_FILE = ledger;

const mockQuery = jest.fn();
jest.mock('../../src/database/models', () => ({
  sequelize: { query: mockQuery, transaction: async (fn) => fn('tx') },
}));

const { RUN_LIMITS } = require('../../src/modules/insurance-intelligence/agents/meter');
const { PRICES } = require('../../src/config/ai-pricing');
const budget = require('../../src/modules/insurance-intelligence/budget.service');

const request = { operationId: 'o', attempt: 1, agent: 'coverage_ai', model: 'deepseek-flash', thinking: false };
const limitUsed = () => mockQuery.mock.calls[0][1].replacements.limit;

beforeEach(() => {
  mockQuery.mockReset();
  fs.rmSync(ledger, { force: true });
});

test('sin libro, el tope es el presupuesto completo', async () => {
  mockQuery.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([{ id: 'r' }]);
  await budget.reserve({ ...request, amountNano: 5000n });
  expect(limitUsed()).toBe('100000000');
});

test('con libro, el tope de esta base se reduce por lo gastado en otras', async () => {
  fs.writeFileSync(ledger, JSON.stringify({ usd: 0.046201524 }));
  mockQuery.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([{ id: 'r' }]);
  await budget.reserve({ ...request, amountNano: 5000n });
  expect(limitUsed()).toBe('53798476');
  mockQuery.mockResolvedValueOnce([{ committed: '29005668' }]);
  await expect(budget.snapshot()).resolves.toMatchObject({ remainingNano: 24792808n });
});

test('si el libro iguala o supera el presupuesto no hay saldo y falla cerrado', async () => {
  fs.writeFileSync(ledger, JSON.stringify({ usd: 0.25, pendiente: true }));
  mockQuery.mockResolvedValueOnce([]);
  await expect(budget.reserve({ ...request, amountNano: 1n })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(limitUsed()).toBe('0');
});

test.each(['{no json', JSON.stringify({ usd: -1 }), JSON.stringify({})])(
  'un libro ilegible (%s) rechaza la reserva sin tocar la base',
  async (content) => {
    fs.writeFileSync(ledger, content);
    await expect(budget.reserve({ ...request, amountNano: 1n })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
    expect(mockQuery).not.toHaveBeenCalled();
    mockQuery.mockResolvedValueOnce([{ committed: '0' }]);
    await expect(budget.hasFunds()).resolves.toBe(false);
  },
);

test('el peor caso real de una ejecución (tokens máximos por tarifa) queda bajo el tope de 0,10', () => {
  const worst =
    BigInt(RUN_LIMITS.inputTokens) * PRICES['deepseek-flash'].input +
    BigInt(RUN_LIMITS.outputTokens) * PRICES['deepseek-flash'].output;
  // 200 000 × 300 + 24 576 × 1 200 nano = USD 0,0894912: el tope de costo nunca es el límite activo.
  expect(worst).toBe(89_491_200n);
  expect(worst).toBeLessThan(RUN_LIMITS.costNano);
});
