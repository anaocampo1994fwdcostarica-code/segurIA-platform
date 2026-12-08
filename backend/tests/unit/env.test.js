// Validación del entorno del SERVIDOR con variables sintéticas (sin archivos privados).
const BASE_ENV = { ...process.env };

function loadEnv(overrides = {}, remove = [], wrapperAuthorized = false) {
  process.env = { ...BASE_ENV, ...overrides };
  for (const name of remove) delete process.env[name];
  let env;
  jest.resetModules();
  jest.doMock('../../src/config/manual-runtime-context', () => ({
    isManualWrapperAuthorized: () => wrapperAuthorized,
  }));
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  jest.dontMock('../../src/config/manual-runtime-context');
  return env;
}

describe('config/env', () => {
  let exit;
  let consoleError;

  beforeEach(() => {
    exit = jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  const logged = () => consoleError.mock.calls.flat().join('\n');

  test('entorno válido: devuelve la configuración tipada y congelada', () => {
    const env = loadEnv();
    expect(env).toMatchObject({ NODE_ENV: 'test', DB_NAME: 'seguria_test', DB_PORT: 1, PORT: 3001 });
    expect(Object.isFrozen(env)).toBe(true);
    expect(exit).not.toHaveBeenCalled();
  });

  test('valores por defecto (HOST, PORT, DB_PORT, DB_POOL_MAX)', () => {
    const env = loadEnv({}, ['HOST', 'PORT', 'DB_PORT', 'DB_POOL_MAX']);
    expect(env).toMatchObject({
      HOST: '127.0.0.1',
      PORT: 3000,
      DB_PORT: 5432,
      DB_POOL_MAX: 10,
      APP_PUBLIC_URL: 'http://localhost:5173',
    });
  });

  test.each(['DB_MIGRATOR_USER', 'DB_MIGRATOR_PASSWORD'])('rechaza %s en el servidor', (name) => {
    expect(() => loadEnv({ [name]: 'cualquier-valor' })).toThrow('process.exit(1)');
    expect(logged()).toContain(name);
    expect(logged()).not.toContain('cualquier-valor');
  });

  test('HOST fuera de loopback → exit 1', () => {
    expect(() => loadEnv({ HOST: '0.0.0.0' })).toThrow('process.exit(1)');
    expect(logged()).toContain('HOST');
  });

  test('falta la contraseña → exit 1 sin mostrar valores', () => {
    expect(() => loadEnv({}, ['DB_APP_PASSWORD'])).toThrow('process.exit(1)');
    expect(logged()).toContain('DB_APP_PASSWORD');
  });

  test('NODE_ENV=test contra seguria_dev → exit 1', () => {
    expect(() => loadEnv({ DB_NAME: 'seguria_dev', DB_APP_USER: 'seguria_app' })).toThrow('process.exit(1)');
    expect(logged()).toMatch(/insegura/);
  });

  test('desarrollo contra seguria_test → exit 1', () => {
    expect(() => loadEnv({ NODE_ENV: 'development' })).toThrow('process.exit(1)');
  });

  test('manual acepta únicamente su base, usuario y correo deshabilitado', () => {
    const env = loadEnv({
      NODE_ENV: 'development',
      APP_ENV: 'manual',
      DB_NAME: 'seguria_manual',
      DB_APP_USER: 'seguria_manual_app',
      EMAIL_PROVIDER: 'disabled',
    });
    expect(env.APP_ENV).toBe('manual');
  });

  test('manual rechaza Resend', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'development',
        APP_ENV: 'manual',
        DB_NAME: 'seguria_manual',
        DB_APP_USER: 'seguria_manual_app',
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'synthetic-key',
        EMAIL_TEST_RECIPIENT: 'test@example.test',
      }),
    ).toThrow('process.exit(1)');
    expect(logged()).not.toContain('synthetic-key');
  });

  test('captura manual válida exige wrapper, contexto y destinatario sintético', () => {
    const env = loadEnv(
      {
        NODE_ENV: 'development',
        APP_ENV: 'manual',
        HOST: '127.0.0.1',
        PORT: '3001',
        DB_NAME: 'seguria_manual',
        DB_APP_USER: 'seguria_manual_app',
        EMAIL_PROVIDER: 'disabled',
        APP_PUBLIC_URL: 'http://127.0.0.1:5174',
        MANUAL_CAPTURE_ENABLED: 'true',
        MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43),
        MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
        MANUAL_CAPTURE_TTL_MS: '900000',
        MANUAL_CAPTURE_MAX_ITEMS: '10',
      },
      [],
      true,
    );
    expect(env.MANUAL_CAPTURE_ENABLED).toBe(true);
  });

  test.each(['http://localhost:5173', 'http://localhost:5174'])(
    'captura manual admite el frontend loopback habitual: %s',
    (publicUrl) => {
      const env = loadEnv(
        {
          NODE_ENV: 'development',
          APP_ENV: 'manual',
          HOST: '127.0.0.1',
          PORT: '3001',
          DB_NAME: 'seguria_manual',
          DB_APP_USER: 'seguria_manual_app',
          EMAIL_PROVIDER: 'disabled',
          APP_PUBLIC_URL: publicUrl,
          MANUAL_CAPTURE_ENABLED: 'true',
          MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43),
          MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
        },
        [],
        true,
      );
      expect(env.APP_PUBLIC_URL).toBe(publicUrl);
    },
  );

  test.each([
    ['without wrapper', { MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43) }, false],
    ['with invalid key', { MANUAL_CAPTURE_OPERATOR_KEY: 'invalid' }, true],
    [
      'with real recipient',
      { MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43), MANUAL_CAPTURE_RECIPIENTS: 'real@correo.com' },
      true,
    ],
    [
      'with a non-loopback frontend',
      { MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43), APP_PUBLIC_URL: 'http://frontend.example.test:5173' },
      true,
    ],
    ['with excessive TTL', { MANUAL_CAPTURE_OPERATOR_KEY: 'A'.repeat(43), MANUAL_CAPTURE_TTL_MS: '99999999' }, true],
  ])('captura manual rechaza configuración incompatible: %s', (label, extra, wrapperAuthorized) => {
    expect(() =>
      loadEnv(
        {
          NODE_ENV: 'development',
          APP_ENV: 'manual',
          HOST: '127.0.0.1',
          PORT: '3001',
          DB_NAME: 'seguria_manual',
          DB_APP_USER: 'seguria_manual_app',
          EMAIL_PROVIDER: 'disabled',
          APP_PUBLIC_URL: 'http://127.0.0.1:5174',
          MANUAL_CAPTURE_ENABLED: 'true',
          MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
          MANUAL_CAPTURE_TTL_MS: '900000',
          ...extra,
        },
        [],
        wrapperAuthorized,
      ),
    ).toThrow('process.exit(1)');
  });

  test('producción contra seguria_dev → exit 1', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', DB_NAME: 'seguria_dev', DB_APP_USER: 'seguria_app' })).toThrow(
      'process.exit(1)',
    );
  });

  test('la contraseña nunca aparece en los mensajes', () => {
    expect(() => loadEnv({ DB_NAME: 'seguria_dev' })).toThrow();
    expect(logged()).not.toContain(BASE_ENV.DB_APP_PASSWORD);
  });
});
