// ADR 0029 y 0030: almacenamiento remoto e IA en demo, apagados por defecto y fallando cerrado.
const { randomBytes } = require('node:crypto');
const { checkDemoAi, checkDemoStorage } = require('../../src/config/demo-features');

const secret = () => randomBytes(32).toString('base64url');
const REF = 'abcdefghijklmnopqrst';
const SHARED = secret();
const storage = {
  APP_ENV: 'demo',
  DOCUMENT_STORAGE_DRIVER: 'supabase',
  SUPABASE_PROJECT_REF: REF,
  SUPABASE_STORAGE_URL: `https://${REF}.supabase.co`,
  SUPABASE_STORAGE_SECRET_KEY: 'clave-sintetica-de-prueba',
  SUPABASE_STORAGE_BUCKET: 'documentos-demo',
  DOCUMENT_ENCRYPTION_KEY: secret(),
};
const ai = {
  APP_ENV: 'demo',
  AI_DEMO_ENABLED: true,
  LLM_PROVIDER: 'deepseek',
  AI_BUDGET_USD: '0.10',
  AI_DAILY_LIMIT: 20,
  AI_MAX_CONCURRENCY: 2,
  AI_RATE_LIMIT_PER_MINUTE: 5,
};

test('apagados no exigen nada', () => {
  expect(checkDemoStorage({ DOCUMENT_STORAGE_DRIVER: 'local' })).toEqual([]);
  expect(checkDemoAi({ AI_DEMO_ENABLED: false })).toEqual([]);
});

test('configuraciones completas de demo son válidas', () => {
  expect(checkDemoStorage(storage)).toEqual([]);
  expect(checkDemoAi(ai)).toEqual([]);
});

test.each([
  [{ APP_ENV: 'production' }, 'APP_ENV=demo'],
  [{ APP_ENV: 'development' }, 'APP_ENV=demo'],
  [{ SUPABASE_STORAGE_URL: 'https://otro.supabase.co' }, 'SUPABASE_STORAGE_URL'],
  [{ SUPABASE_STORAGE_URL: `http://${REF}.supabase.co` }, 'SUPABASE_STORAGE_URL'],
  [{ SUPABASE_STORAGE_SECRET_KEY: undefined }, 'SUPABASE_STORAGE_SECRET_KEY'],
  [{ SUPABASE_STORAGE_BUCKET: undefined }, 'SUPABASE_STORAGE_BUCKET'],
  [{ DOCUMENT_ENCRYPTION_KEY: undefined }, 'DOCUMENT_ENCRYPTION_KEY'],
  [{ CSRF_SECRET: SHARED, DOCUMENT_ENCRYPTION_KEY: SHARED }, 'independiente'],
  [{ AUTOMATION_HMAC_SECRET: SHARED, DOCUMENT_ENCRYPTION_KEY: SHARED }, 'independiente'],
  [{ DOCUMENT_ENCRYPTION_KEY: randomBytes(48).toString('base64url') }, '32 bytes'],
])('almacenamiento remoto rechaza %j', (extra, problem) => {
  expect(checkDemoStorage({ ...storage, ...extra }).join()).toContain(problem);
});

test.each([
  [{ APP_ENV: 'production' }, 'APP_ENV=demo'],
  [{ AI_BUDGET_USD: '0' }, 'AI_BUDGET_USD'],
  [{ AI_BUDGET_USD: '1.000000001' }, 'AI_BUDGET_USD'],
  [{ AI_DAILY_LIMIT: 60 }, 'AI_DAILY_LIMIT'],
  [{ AI_MAX_CONCURRENCY: 3 }, 'AI_MAX_CONCURRENCY'],
  [{ AI_RATE_LIMIT_PER_MINUTE: 10 }, 'AI_RATE_LIMIT_PER_MINUTE'],
])('IA en demo rechaza %j', (extra, problem) => {
  expect(checkDemoAi({ ...ai, ...extra }).join()).toContain(problem);
});
