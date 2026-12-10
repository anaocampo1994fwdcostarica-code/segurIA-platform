// Variables de la orquestación de agentes (ADR 0034): valores por defecto, interruptor y límites.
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
  DB_SSL_CA_PEM: FAKE_PEM.replace(/\n/g, '\n'),
  SUPABASE_PROJECT_REF: REF,
  COOKIE_SECURE: 'true',
  APP_PUBLIC_URL: 'https://seguria-demo.example.test',
  CORS_ALLOWED_ORIGINS: 'https://seguria-demo.example.test',
};

function loadEnv(overrides = {}, base = {}) {
  process.env = { ...BASE_ENV, ...base, ...overrides };
  let env;
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  return env;
}

describe('config/env: agentes como motores internos', () => {
  beforeEach(() => {
    jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  test('valores por defecto del diseño: encendido en pruebas, reserva del 20 %, tope automático de 12', () => {
    expect(loadEnv()).toMatchObject({
      AGENT_JOBS_ENABLED: true,
      AGENT_JOBS_INLINE: false,
      AGENT_JOBS_MAX_ATTEMPTS: 3,
      AGENT_JOBS_LEASE_SECONDS: 90,
      AGENT_JOBS_DRAIN_BATCH: 3,
      AGENT_AUTO_DAILY_LIMIT: 12,
      AGENT_AUTO_BUDGET_RESERVE_PCT: 20,
    });
  });

  test('sin valor explícito la orquestación automática queda apagada en demo', () => {
    expect(loadEnv({}, DEMO_ENV).AGENT_JOBS_ENABLED).toBe(false);
    expect(loadEnv({ AGENT_JOBS_ENABLED: 'true' }, DEMO_ENV).AGENT_JOBS_ENABLED).toBe(true);
  });

  test('el interruptor explícito y los límites se leen del entorno', () => {
    expect(
      loadEnv({
        AGENT_JOBS_ENABLED: 'false',
        AGENT_JOBS_INLINE: 'true',
        AGENT_AUTO_DAILY_LIMIT: '5',
        AGENT_AUTO_BUDGET_RESERVE_PCT: '30',
      }),
    ).toMatchObject({
      AGENT_JOBS_ENABLED: false,
      AGENT_JOBS_INLINE: true,
      AGENT_AUTO_DAILY_LIMIT: 5,
      AGENT_AUTO_BUDGET_RESERVE_PCT: 30,
    });
  });

  test.each([
    ['AGENT_JOBS_ENABLED', 'quizas'],
    ['AGENT_JOBS_MAX_ATTEMPTS', '0'],
    ['AGENT_JOBS_LEASE_SECONDS', '10'],
    ['AGENT_AUTO_DAILY_LIMIT', '0'],
    ['AGENT_AUTO_BUDGET_RESERVE_PCT', '95'],
  ])('rechaza %s=%s', (name, value) => {
    expect(() => loadEnv({ [name]: value })).toThrow('process.exit(1)');
  });
});

describe('config/env: autorización de consumo real (ADR 0035)', () => {
  const real = { LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'clave-sintetica-no-valida', NODE_ENV: 'development' };
  const local = { LOCALAPPDATA: 'local-sintetico', DB_NAME: 'seguria_dev', DB_APP_USER: 'seguria_app' };

  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  test('sin configurar no se autoriza nada; con proveedor real hay libro compartido', () => {
    const env = loadEnv({ ...real, ...local, DB_PORT: '5432' });
    expect(env.AI_REAL_EXECUTION).toBe('off');
    expect(env.AI_TOTAL_CAP_USD).toBe('0.10');
    expect(env.AI_SHARED_LEDGER_FILE).toBe(require('node:path').join('local-sintetico', 'SegurIA', 'ai-ledger.jsonl'));
  });

  test('sin LOCALAPPDATA usa la carpeta personal, y una ruta explícita manda', () => {
    const withoutLocal = loadEnv({ ...real, ...local, DB_PORT: '5432', LOCALAPPDATA: undefined });
    expect(withoutLocal.AI_SHARED_LEDGER_FILE).toMatch(/ai-ledger\.jsonl$/);
    expect(loadEnv({ AI_SHARED_LEDGER_FILE: 'libro.jsonl' }).AI_SHARED_LEDGER_FILE).toBe('libro.jsonl');
    expect(loadEnv().AI_SHARED_LEDGER_FILE).toBe('');
  });
});
