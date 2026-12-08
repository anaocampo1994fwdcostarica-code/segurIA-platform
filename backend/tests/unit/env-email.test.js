const original = { ...process.env };
function load(values) {
  process.env = { ...original, ...values };
  let env;
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  return env;
}
test('modo Resend requiere clave y acepta una configuración explícita', () => {
  const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('exit');
  });
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: undefined })).toThrow('exit');
  expect(log.mock.calls.flat().join(' ')).toContain('RESEND_API_KEY');
  process.env = { ...original };
  expect(() => load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'synthetic-key' })).toThrow('exit');
  expect(log.mock.calls.flat().join(' ')).toContain('EMAIL_TEST_RECIPIENT');
  process.env = { ...original };
  expect(() =>
    load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'synthetic-key', EMAIL_TEST_RECIPIENT: 'invalid' }),
  ).toThrow('exit');
  process.env = { ...original };
  expect(
    load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'synthetic-key', EMAIL_TEST_RECIPIENT: 'test@example.test' })
      .EMAIL_PROVIDER,
  ).toBe('resend');
  exit.mockRestore();
  log.mockRestore();
  process.env = original;
});

describe('validación de Resend en el entorno manual (ADR 0025)', () => {
  const manual = {
    NODE_ENV: 'development',
    APP_ENV: 'manual',
    HOST: '127.0.0.1',
    PORT: '3001',
    DB_NAME: 'seguria_manual',
    DB_APP_USER: 'seguria_manual_app',
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic-key',
    EMAIL_TEST_RECIPIENT: 'delivered+seguria@resend.dev',
    EMAIL_RESEND_VALIDATION: 'true',
    APP_PUBLIC_URL: 'http://localhost:5173',
    MANUAL_CAPTURE_ENABLED: 'false',
  };
  function attempt(values, { wrapper = true } = {}) {
    jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    process.env = { ...original, ...manual, ...values };
    let env;
    try {
      jest.isolateModules(() => {
        if (wrapper) require('../../src/config/manual-runtime-context').authorizeManualWrapper();
        env = require('../../src/config/env');
      });
    } finally {
      process.env = original;
    }
    return env;
  }

  test('se admite con todas las condiciones y mantiene los tokens bloqueados', () => {
    expect(attempt({})).toMatchObject({ EMAIL_PROVIDER: 'resend', EMAIL_AUTH_RESEND_DEV_APPROVED: false });
  });

  test.each([
    ['sin activación explícita', { EMAIL_RESEND_VALIDATION: 'false' }],
    ['destinatario no sintético', { EMAIL_TEST_RECIPIENT: 'persona@example.test' }],
    ['una etiqueta no autorizada', { EMAIL_TEST_RECIPIENT: 'delivered+otra@resend.dev' }],
    ['un subdominio parecido', { EMAIL_TEST_RECIPIENT: 'delivered@resend.dev.example.test' }],
    ['dirección de prueba distinta de delivered', { EMAIL_TEST_RECIPIENT: 'bounced@resend.dev' }],
    ['URL pública no local', { APP_PUBLIC_URL: 'https://seguria.example' }],
    ['host expuesto', { HOST: '0.0.0.0' }],
    ['proveedor simulado', { EMAIL_PROVIDER: 'simulated' }],
  ])('se rechaza con %s', (_name, values) => {
    expect(() => attempt(values)).toThrow('exit');
  });

  test('también admite la dirección de prueba sin etiqueta', () => {
    expect(attempt({ EMAIL_TEST_RECIPIENT: 'delivered@resend.dev' }).EMAIL_PROVIDER).toBe('resend');
  });

  test('se rechaza fuera del arranque oficial', () => {
    expect(() => attempt({}, { wrapper: false })).toThrow('exit');
  });

  test('la aprobación del riesgo no se admite fuera del entorno manual', () => {
    expect(() =>
      attempt({
        APP_ENV: 'development',
        DB_NAME: original.DB_NAME,
        DB_APP_USER: original.DB_APP_USER,
        NODE_ENV: original.NODE_ENV,
        EMAIL_AUTH_RESEND_DEV_APPROVED: 'true',
      }),
    ).toThrow('exit');
  });
});
