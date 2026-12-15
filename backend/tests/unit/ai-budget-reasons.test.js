// A la persona siempre le llega AI_BUDGET_EXHAUSTED, pero el motivo real se registra (sin rutas ni valores):
// un libro de gasto que falla cerrado ya no se confunde con un tope agotado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-ledger-reasons-'));
const missingLedger = path.join(dir, 'carpeta-inexistente', 'ai-ledger.jsonl');
const brokenExternal = path.join(dir, 'externo.json');
process.env.AI_BUDGET_USD = '0.10';
process.env.AI_TOTAL_CAP_USD = '0.10';
process.env.AI_SHARED_LEDGER_FILE = missingLedger;
process.env.AI_EXTERNAL_LEDGER_FILE = '';

const mockQuery = jest.fn();
jest.mock('../../src/database/models', () => ({
  sequelize: { query: mockQuery, transaction: async (fn) => fn('tx') },
}));
const budget = require('../../src/modules/insurance-intelligence/budget.service');

const request = { operationId: 'o', attempt: 1, agent: 'policy_reader', model: 'deepseek-flash', thinking: false };
let warn;

beforeEach(() => {
  mockQuery.mockReset();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const logged = () => warn.mock.calls.map((call) => call.join(' ')).join('\n');

test('libro compartido ausente: error de presupuesto, motivo en el registro y sin tocar la base', async () => {
  await expect(budget.reserve({ ...request, amountNano: 5000n })).rejects.toMatchObject({
    status: 429,
    code: 'AI_BUDGET_EXHAUSTED',
  });
  expect(mockQuery).not.toHaveBeenCalled();
  expect(logged()).toContain('AI_SHARED_LEDGER_FILE');
  // Carpeta inexistente (el caso de Render con la ruta por omisión): no se puede ni crear el bloqueo.
  expect(logged()).toContain('No se pudo bloquear el libro de gasto');
});

test('carpeta existente pero sin libro (sin línea base): el motivo es que falta el libro', async () => {
  jest.resetModules();
  process.env.AI_SHARED_LEDGER_FILE = path.join(dir, 'ai-ledger.jsonl');
  const fresh = require('../../src/modules/insurance-intelligence/budget.service');
  await expect(fresh.reserve({ ...request, amountNano: 5000n })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(mockQuery).not.toHaveBeenCalled();
  expect(logged()).toContain('Falta el libro de gasto');
  expect(logged()).not.toContain(dir);
});

test('el registro no incluye rutas del sistema de archivos', async () => {
  await expect(budget.reserve({ ...request, amountNano: 5000n })).rejects.toBeDefined();
  expect(logged()).not.toContain(dir);
  expect(logged()).not.toContain('carpeta-inexistente');
  expect(logged()).not.toMatch(/[A-Za-z]:\\|\/tmp\//);
});

test('tope de la base agotado: se registra el motivo distinto', async () => {
  // Sin libro compartido y con la reserva rechazada por la base.
  jest.resetModules();
  process.env.AI_SHARED_LEDGER_FILE = '';
  const fresh = require('../../src/modules/insurance-intelligence/budget.service');
  mockQuery.mockResolvedValueOnce([]);
  await expect(fresh.reserve({ ...request, amountNano: 5000n })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(logged()).toContain('AI_BUDGET_USD');
  expect(logged()).not.toContain('AI_SHARED_LEDGER_FILE');
});

test('libro externo ilegible: motivo registrado y falla cerrado', async () => {
  jest.resetModules();
  process.env.AI_SHARED_LEDGER_FILE = '';
  process.env.AI_EXTERNAL_LEDGER_FILE = brokenExternal;
  fs.writeFileSync(brokenExternal, 'no es json');
  const fresh = require('../../src/modules/insurance-intelligence/budget.service');
  await expect(fresh.reserve({ ...request, amountNano: 5000n })).rejects.toMatchObject({ code: 'AI_BUDGET_EXHAUSTED' });
  expect(logged()).toContain('AI_EXTERNAL_LEDGER_FILE');
  expect(logged()).not.toContain(brokenExternal);
});

test('con saldo y sin libros no se registra ningún rechazo', async () => {
  jest.resetModules();
  process.env.AI_SHARED_LEDGER_FILE = '';
  process.env.AI_EXTERNAL_LEDGER_FILE = '';
  const fresh = require('../../src/modules/insurance-intelligence/budget.service');
  mockQuery.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([{ id: 'r' }]);
  await expect(fresh.reserve({ ...request, amountNano: 5000n })).resolves.toMatchObject({ id: 'r' });
  expect(warn).not.toHaveBeenCalled();
});
