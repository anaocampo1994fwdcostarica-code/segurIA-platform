// RF-26: el estado nunca se afirma sin evidencia. Modelos y configuración simulados.
const SERVICE = '../../src/modules/platform-administration/integration-log.service';

function load(env, model = {}) {
  let service;
  jest.isolateModules(() => {
    jest.doMock('../../src/config/env', () => env);
    jest.doMock('../../src/database/models', () => ({ IntegrationLog: model }));
    service = jest.requireActual(SERVICE);
  });
  return service;
}

const live = {
  LLM_PROVIDER: 'deepseek',
  DEEPSEEK_API_KEY: 'sintetica',
  EMAIL_PROVIDER: 'resend',
  RESEND_API_KEY: 'sintetica',
  AUTOMATION_HMAC_SECRET: 'sintetico',
};
const empty = { findOne: jest.fn().mockResolvedValue(null), findAll: jest.fn().mockResolvedValue([]) };

test.each([
  ['disabled', null, 'disabled'],
  ['simulated', { outcome: 'success' }, 'simulated'],
  ['live', null, 'no_evidence'],
  ['live', { outcome: 'success' }, 'operational'],
  ['live', { outcome: 'failure' }, 'error'],
])('modo %s con último intento %j → %s', (mode, attempt, expected) => {
  expect(load(live, empty).deriveState(mode, attempt)).toBe(expected);
});

test('con credenciales y sin ejecuciones no se declara operativo', async () => {
  const status = await load(live, empty).getStatus();
  expect(status.map((item) => item.state)).toEqual(['no_evidence', 'no_evidence', 'no_evidence']);
  expect(status.every((item) => item.configured && item.credentialPresent)).toBe(true);
  expect(JSON.stringify(status)).not.toContain('sintetic');
});

test('sin configuración queda deshabilitado', async () => {
  const status = await load({ LLM_PROVIDER: 'disabled', EMAIL_PROVIDER: 'disabled' }, empty).getStatus();
  expect(status.map((item) => item.state)).toEqual(['disabled', 'disabled', 'disabled']);
});

test('si no se puede leer la evidencia, el estado es desconocido', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const broken = { findOne: jest.fn().mockRejectedValue(new Error('caída')), findAll: jest.fn() };
  const status = await load(live, broken).getStatus();
  expect(status.map((item) => item.state)).toEqual(['unknown', 'unknown', 'unknown']);
});

test.each([
  [undefined, null],
  ['http_401', 'http_401'],
  ['AI_BUSY', 'ai_busy'],
  ['risk-not-approved', 'risk_not_approved'],
  ['fallo para persona@example.test', 'unclassified'],
  ['x'.repeat(41), 'unclassified'],
])('sanea %j', (input, expected) => {
  expect(load(live, empty).sanitizeCode(input)).toBe(expected);
});
