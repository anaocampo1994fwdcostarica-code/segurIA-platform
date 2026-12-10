// ADR 0035: puerta de autorización del consumo real, libro compartido e informes sin sobrescritura.
// Nada sale a la red: fetch está espiado y el presupuesto simulado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const mockBudget = { reserve: jest.fn(), settle: jest.fn() };
jest.mock('../../src/modules/insurance-intelligence/budget.service', () => mockBudget);

function load(variables) {
  let service;
  jest.isolateModules(() => {
    const previous = { ...process.env };
    Object.assign(process.env, { LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'clave-sintetica-no-valida' }, variables);
    service = require('../../src/modules/insurance-intelligence/deepseek.service');
    process.env = previous;
  });
  return service;
}

const request = {
  agent: 'seguro_chat',
  messages: [{ role: 'user', content: 'u' }],
  tools: [{ type: 'function', function: { name: 'abstenerse', parameters: { type: 'object' } } }],
};

describe('autorización del proveedor real', () => {
  test.each([
    ['sin configurar', undefined, 'person'],
    ['off', 'off', 'person'],
    ['manual sin persona (arranque, reintento, recuperado)', 'manual', undefined],
  ])('%s: no reserva ni envía y no cae al simulador', async (_name, mode, initiator) => {
    const spy = jest.spyOn(global, 'fetch');
    const service = load(mode ? { AI_REAL_EXECUTION: mode } : {});
    await expect(service.decide({ ...request, initiator })).rejects.toMatchObject({
      status: 403,
      code: 'AI_REAL_NOT_AUTHORIZED',
    });
    expect(spy).not.toHaveBeenCalled();
    expect(mockBudget.reserve).not.toHaveBeenCalled();
  });

  test('matriz de autorización', () => {
    expect(load({ AI_REAL_EXECUTION: 'manual' }).isAuthorized('person')).toBe(true);
    expect(load({ AI_REAL_EXECUTION: 'automatic' }).isAuthorized()).toBe(true);
    expect(load({ LLM_PROVIDER: 'simulated' }).isAuthorized()).toBe(true);
  });
});

describe('libro compartido', () => {
  const ledger = require('../../src/modules/insurance-intelligence/shared-ledger');
  let dir;
  let file;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-ledger-'));
    file = path.join(dir, 'ledger.jsonl');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const reserve = (id, amountNano = 300n, capNano = 1000n) =>
    ledger.reserve(file, { id, amountNano, capNano, database: 'seguria_test' });

  test('falla cerrado sin línea base, ilegible o bloqueado', async () => {
    await expect(reserve('a')).rejects.toMatchObject({ code: 'LEDGER_UNAVAILABLE' });
    fs.writeFileSync(file, 'no es json\n');
    await expect(reserve('a')).rejects.toMatchObject({ code: 'LEDGER_UNAVAILABLE' });
    fs.rmSync(file);
    ledger.init(file, { baselineNano: 0n, note: 'prueba' });
    fs.writeFileSync(`${file}.lock`, '');
    await expect(reserve('a')).rejects.toMatchObject({ code: 'LEDGER_UNAVAILABLE' });
  }, 15_000);

  test('suma línea base, reservas y liquidaciones, y no sobrescribe', async () => {
    ledger.init(file, { baselineNano: 500n, note: 'prueba' });
    expect(await reserve('a')).toBe(true);
    expect(await reserve('b')).toBe(false);
    await ledger.settle(file, { id: 'a', chargedNano: 100n });
    expect(ledger.read(file).totalNano).toBe(600n);
    expect(() => ledger.init(file, { baselineNano: 0n, note: 'otra' })).toThrow();
  });

  test('procesos concurrentes no superan el tope', async () => {
    ledger.init(file, { baselineNano: 0n, note: 'prueba' });
    const module = require.resolve('../../src/modules/insurance-intelligence/shared-ledger');
    const script = `require(process.argv[1]).reserve(process.argv[2], { id: process.argv[3], amountNano: 300n,
      capNano: 1000n, database: 'x' }).then((fits) => process.stdout.write(fits ? '1' : '0'))`;
    const run = (id) =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['-e', script, module, file, id]);
        let out = '';
        child.stdout.on('data', (chunk) => (out += chunk));
        child.on('error', reject);
        child.on('close', () => resolve(out));
      });
    const results = await Promise.all(Array.from({ length: 6 }, (_, index) => run(`p${index}`)));
    expect(results.filter((value) => value === '1')).toHaveLength(3);
    expect(ledger.read(file).totalNano).toBe(900n);
  }, 30_000);
});

describe('informes de evaluación', () => {
  const { writeReport } = require('../../evals/lib/report-file');

  test('dos informes del mismo instante coexisten y un --out real no se pisa', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-report-'));
    const options = { root, mode: 'real', generatedAt: '2026-12-09T17:05:00.000Z', live: true };
    const first = writeReport(options, 'uno');
    const second = writeReport(options, 'dos');
    expect(second).not.toBe(first);
    expect(fs.readFileSync(first, 'utf8')).toBe('uno');
    const third = writeReport({ ...options, out: path.relative(root, first) }, 'tres');
    expect(third).not.toBe(first);
    expect(fs.readFileSync(first, 'utf8')).toBe('uno');
    fs.rmSync(root, { recursive: true, force: true });
  });
});
