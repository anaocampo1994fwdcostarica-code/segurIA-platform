// Contabilidad del gasto real entre entornos: solo lectura, sin secretos y con falla cerrada.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  describeSpend,
  evaluateTotalCap,
  readEnvironmentSpend,
  readLedger,
  readSpend,
  stageWorstCaseUsd,
  totalSpentNano,
} = require('../../evals/lib/spend');

const SECRET = 'contrasena-sintetica-no-imprimir';
const manual = { name: 'manual', file: '.env.manual', database: 'seguria_manual' };
const environmentFile = (database) =>
  `DB_HOST=localhost\nDB_PORT=5432\nDB_NAME=${database}\nDB_APP_USER=app_sintetico\nDB_APP_PASSWORD=${SECRET}\n`;

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-spend-'));
  fs.writeFileSync(path.join(dir, '.env.manual'), environmentFile('seguria_manual'));
  fs.writeFileSync(path.join(dir, '.env.test'), environmentFile('seguria_test'));
  fs.writeFileSync(path.join(dir, '.env'), environmentFile('seguria_dev'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Cliente falso: devuelve la suma indicada y registra lo que se le pide. */
const fakeClient =
  (rowFor, log = []) =>
  (config) => ({
    async connect() {
      log.push(['connect', config.database]);
      if (rowFor(config.database) instanceof Error) throw rowFor(config.database);
    },
    async query(sql) {
      log.push(['query', sql.split('\n')[0].slice(0, 20)]);
      return sql.includes('ai_provider_attempts') ? { rows: [rowFor(config.database)] } : { rows: [] };
    },
    async end() {},
  });
const row = (nano, database, attempts = 3) => ({ nano: String(nano), attempts, database });

test('suma charged_nano de cada base en una transacción de solo lectura y no devuelve credenciales', async () => {
  const log = [];
  const result = await readEnvironmentSpend(manual, {
    baseDir: dir,
    createClient: fakeClient((database) => row(24_498_000, database, 35), log),
  });
  expect(result).toEqual({ name: 'manual', database: 'seguria_manual', nano: 24_498_000n, attempts: 35 });
  expect(log.map(([kind]) => kind)).toEqual(['connect', 'query', 'query', 'query']);
  expect(log[1][1]).toContain('BEGIN READ ONLY');
  expect(JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(SECRET);
});

test('falla cerrado: archivo ausente, base equivocada, conexión rota o identidad distinta', async () => {
  fs.rmSync(path.join(dir, '.env.manual'));
  expect(await readEnvironmentSpend(manual, { baseDir: dir })).toMatchObject({
    error: expect.stringContaining('falta'),
  });

  fs.writeFileSync(path.join(dir, '.env.manual'), environmentFile('seguria_dev'));
  expect(await readEnvironmentSpend(manual, { baseDir: dir })).toMatchObject({
    error: expect.stringContaining('no apunta a seguria_manual'),
  });

  fs.writeFileSync(path.join(dir, '.env.manual'), environmentFile('seguria_manual'));
  const broken = Object.assign(new Error(`password authentication failed ${SECRET}`), { code: '28P01' });
  const failed = await readEnvironmentSpend(manual, { baseDir: dir, createClient: fakeClient(() => broken) });
  expect(failed.error).toBe('no se pudo leer (28P01)');
  expect(JSON.stringify(failed)).not.toContain(SECRET);

  const other = await readEnvironmentSpend(manual, {
    baseDir: dir,
    createClient: fakeClient(() => row(1, 'seguria_prod')),
  });
  expect(other.error).toContain('no corresponde');
});

test('el libro cuenta una sola vez el gasto de pruebas: manual + el mayor entre la base de pruebas y el libro', () => {
  const make = (manualNano, testNano, ledgerNano) => ({
    environments: [
      { name: 'manual', nano: manualNano },
      { name: 'test', nano: testNano },
    ],
    ledger: { nano: ledgerNano },
  });
  // Lo informado por la usuaria: ≈ 0,0245 manual y ≈ 0,0015 en pruebas (base y libro lo registran).
  expect(totalSpentNano(make(24_500_000n, 1_500_000n, 1_517_000n))).toBe(26_017_000n);
  expect(totalSpentNano(make(24_500_000n, 0n, 1_517_000n))).toBe(26_017_000n);
  expect(totalSpentNano(make(24_500_000n, 3_000_000n, 1_517_000n))).toBe(27_500_000n);
});

const spend = (manualNano, testNano = 0n, ledgerNano = 0n) => ({
  environments: [
    { name: 'manual', database: 'seguria_manual', nano: manualNano, attempts: 1 },
    { name: 'test', database: 'seguria_test', nano: testNano, attempts: 1 },
  ],
  ledger: { nano: ledgerNano, present: true },
});

test('el tope total (0,10 por defecto) se aplica a gasto + peor caso y se puede parametrizar', () => {
  const base = spend(24_500_000n, 0n, 1_517_000n);
  const ok = evaluateTotalCap({ spend: base, worstCaseUsd: 0.029 });
  expect(ok).toMatchObject({ allowed: true, totalCapUsd: 0.1 });
  expect(ok.projectedUsd).toBeCloseTo(0.055017, 6);
  expect(ok.remainingUsd).toBeCloseTo(0.073983, 6);

  const refused = evaluateTotalCap({ spend: base, worstCaseUsd: 0.08 });
  expect(refused.allowed).toBe(false);
  expect(refused.reason).toContain('Tope total superado');

  expect(evaluateTotalCap({ spend: base, worstCaseUsd: 0.08, totalCapUsd: 0.2 }).allowed).toBe(true);
  // Exactamente en el tope se permite; un nano por encima, no.
  expect(evaluateTotalCap({ spend: spend(90_000_000n), worstCaseUsd: 0.01 }).allowed).toBe(true);
  expect(evaluateTotalCap({ spend: spend(90_000_001n), worstCaseUsd: 0.01 }).allowed).toBe(false);
});

test('sin lectura completa de los entornos o del libro no se autoriza nada', () => {
  const incomplete = spend(0n);
  incomplete.environments[0] = { name: 'manual', database: 'seguria_manual', error: 'no se pudo leer (ECONNREFUSED)' };
  expect(evaluateTotalCap({ spend: incomplete, worstCaseUsd: 0 })).toMatchObject({ allowed: false });
  const badLedger = spend(0n);
  badLedger.ledger = { error: 'el libro de gasto no es legible' };
  expect(evaluateTotalCap({ spend: badLedger, worstCaseUsd: 0 }).reason).toContain('libro');
});

test('lee el libro de la evaluación y detecta uno ilegible', () => {
  const file = path.join(dir, '.gasto-real.json');
  expect(readLedger(file)).toEqual({ nano: 0n, present: false });
  fs.writeFileSync(file, JSON.stringify({ usd: 0.001516668 }));
  expect(readLedger(file).nano).toBe(1_516_668n);
  fs.writeFileSync(file, JSON.stringify({ usd: 0.25, pendiente: true }));
  expect(readLedger(file)).toMatchObject({ nano: 250_000_000n, pending: true });
  fs.writeFileSync(file, '{no es json');
  expect(readLedger(file)).toHaveProperty('error');
});

test('readSpend recorre manual y pruebas y el informe no contiene secretos', async () => {
  const result = await readSpend({
    baseDir: dir,
    ledgerPath: path.join(dir, '.gasto-real.json'),
    createClient: fakeClient((database) => row(database === 'seguria_manual' ? 24_498_000 : 1_500_000, database)),
  });
  expect(result.environments.map((item) => item.database)).toEqual(['seguria_manual', 'seguria_dev', 'seguria_test']);
  const text = describeSpend(result, 0.1).join('\n');
  expect(text).toContain('USD 0.024498');
  expect(text).toContain('TOTAL   USD 0.027498');
  expect(text).not.toContain(SECRET);
  expect(text).not.toContain('app_sintetico');
});

test('peor caso teórico de una selección: escala al máximo de llamadas del motor y exige la estimación', () => {
  const estimate = {
    casos: [
      {
        id: 'COV-01',
        agente: 'coverage_ai',
        llamadas: 2,
        costoMaximoTeoricoUsd: 0.008,
        memoriaInicial: { costoMaximoTeoricoUsd: 0 },
      },
      {
        id: 'SC-01',
        agente: 'seguro_chat',
        llamadas: 7,
        costoMaximoTeoricoUsd: 0.05,
        memoriaInicial: { costoMaximoTeoricoUsd: 0.01 },
      },
    ],
  };
  // 2 llamadas simuladas → hasta 7 permitidas: 0,008 × 3,5.
  expect(stageWorstCaseUsd(['COV-01'], estimate)).toEqual({ usd: 0.028 });
  // La memoria inicial no se escala; el resto ya está en 7 llamadas.
  expect(stageWorstCaseUsd(['SC-01'], estimate)).toEqual({ usd: 0.05 });
  expect(stageWorstCaseUsd(['COV-01', 'SC-01'], estimate).usd).toBeCloseTo(0.078, 6);
  expect(stageWorstCaseUsd(['NO-EXISTE'], estimate)).toHaveProperty('error');
});
