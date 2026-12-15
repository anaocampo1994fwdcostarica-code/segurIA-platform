// Libros de gasto en archivo: explícito manda; vacío u «off» los apagan; sin valor, apagados en la demo.
// Causa real del 15/12: en Render las variables vacías no se inyectan, el servidor tomaba la ruta por
// omisión (un archivo local que no existe) y el libro, al fallar cerrado, bloqueaba toda la IA.
const os = require('node:os');
const path = require('node:path');
const { resolveLedgerFile } = require('../../src/config/ai-ledger');

const BASE_ENV = { ...process.env };
const REF = 'abcdefghijklmnopqrst';
const FAKE_PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUZmFrZQ==\n-----END CERTIFICATE-----\n';
const DEMO_ENV = {
  NODE_ENV: 'production',
  APP_ENV: 'demo',
  HOST: '0.0.0.0',
  DB_HOST: 'aws-0-us-west-2.pooler.supabase.com',
  DB_PORT: '5432',
  DB_NAME: 'postgres',
  DB_APP_USER: `seguria_demo_app.${REF}`,
  DB_APP_PASSWORD: 'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaUe6NqKtVb1oXi',
  DB_POOL_MAX: '5',
  DB_SSL_MODE: 'verify-full',
  DB_SSL_CA_PEM: FAKE_PEM.replace(/\n/g, '\\n'),
  SUPABASE_PROJECT_REF: REF,
  COOKIE_SECURE: 'true',
  APP_PUBLIC_URL: 'https://seguria-demo.example.test',
  CORS_ALLOWED_ORIGINS: 'https://seguria-demo.example.test',
  // IA de la demostración tal como está desplegada: DeepSeek, tope de 0,50 USD, sin libros en archivo.
  LLM_PROVIDER: 'deepseek',
  DEEPSEEK_API_KEY: 'clave-sintetica-no-valida',
  AI_DEMO_ENABLED: 'true',
  AI_BUDGET_USD: '0.50',
  AI_TOTAL_CAP_USD: '0.50',
  AI_DAILY_LIMIT: '20',
  AI_RATE_LIMIT_PER_MINUTE: '5',
  AI_MAX_CONCURRENCY: '2',
};

function loadEnv(overrides = {}, remove = []) {
  process.env = { ...BASE_ENV, ...DEMO_ENV, ...overrides };
  for (const name of remove) delete process.env[name];
  let env;
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  return env;
}

describe('resolveLedgerFile', () => {
  const fallback = () => 'ruta-por-omision.jsonl';
  const dev = { appEnv: 'development', nodeEnv: 'development', llmProvider: 'deepseek' };

  test('un valor explícito manda, también en la demo', () => {
    expect(resolveLedgerFile('libro.jsonl', dev, fallback)).toBe('libro.jsonl');
    expect(resolveLedgerFile('libro.jsonl', { ...dev, appEnv: 'demo' }, fallback)).toBe('libro.jsonl');
    expect(resolveLedgerFile('  libro.jsonl  ', dev, fallback)).toBe('libro.jsonl');
  });

  test.each(['', '   ', 'off', 'OFF', ' Off '])('el valor %j apaga el libro', (value) => {
    expect(resolveLedgerFile(value, dev, fallback)).toBe('');
    expect(resolveLedgerFile(value, { ...dev, appEnv: 'demo' }, fallback)).toBe('');
  });

  test('sin valor, en la demo queda apagado y ni siquiera calcula la ruta por omisión', () => {
    const calc = jest.fn(fallback);
    expect(resolveLedgerFile(undefined, { appEnv: 'demo', nodeEnv: 'production', llmProvider: 'deepseek' }, calc)).toBe(
      '',
    );
    expect(calc).not.toHaveBeenCalled();
  });

  test('sin valor y fuera de la demo se conserva el comportamiento anterior', () => {
    expect(resolveLedgerFile(undefined, dev, fallback)).toBe('ruta-por-omision.jsonl');
    expect(resolveLedgerFile(undefined, { ...dev, llmProvider: 'simulated' }, fallback)).toBe('');
    expect(resolveLedgerFile(undefined, { ...dev, nodeEnv: 'test' }, fallback)).toBe('');
    expect(resolveLedgerFile(undefined, { ...dev, appEnv: 'production', nodeEnv: 'production' }, fallback)).toBe(
      'ruta-por-omision.jsonl',
    );
  });
});

describe('config/env: libros de gasto con la configuración de la demostración', () => {
  beforeEach(() => {
    jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = { ...BASE_ENV };
    jest.restoreAllMocks();
  });

  test('en la demo, con las variables ausentes (Render no inyecta las vacías), los libros están apagados', () => {
    const env = loadEnv({}, ['AI_SHARED_LEDGER_FILE', 'AI_EXTERNAL_LEDGER_FILE']);
    expect(env.AI_SHARED_LEDGER_FILE).toBe('');
    expect(env.AI_EXTERNAL_LEDGER_FILE).toBe('');
    // El tope que sigue vigente es el de la base.
    expect(env.AI_BUDGET_USD).toBe('0.50');
  });

  test.each([[''], ['off'], ['OFF']])('en la demo, el valor explícito %j también los apaga', (value) => {
    const env = loadEnv({ AI_SHARED_LEDGER_FILE: value, AI_EXTERNAL_LEDGER_FILE: value });
    expect(env.AI_SHARED_LEDGER_FILE).toBe('');
    expect(env.AI_EXTERNAL_LEDGER_FILE).toBe('');
  });

  test('en la demo, una ruta explícita sigue activando el libro', () => {
    const ledger = path.join(os.tmpdir(), 'libro-sintetico.jsonl');
    expect(loadEnv({ AI_SHARED_LEDGER_FILE: ledger }).AI_SHARED_LEDGER_FILE).toBe(ledger);
  });
});
