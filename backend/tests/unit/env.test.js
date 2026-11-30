// Validación del entorno del SERVIDOR con variables sintéticas (sin archivos privados).
const BASE_ENV = { ...process.env };

function loadEnv(overrides = {}, remove = []) {
  process.env = { ...BASE_ENV, ...overrides };
  for (const name of remove) delete process.env[name];
  let env;
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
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
    expect(env).toMatchObject({ HOST: '127.0.0.1', PORT: 3000, DB_PORT: 5432, DB_POOL_MAX: 10 });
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
