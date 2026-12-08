// Configuración de autenticación (ADR 0010) con variables sintéticas generadas en memoria.
const { randomBytes } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');

const BASE_ENV = { ...process.env };
const secret = (bytes = 32) => randomBytes(bytes).toString('base64url');

function loadEnv(overrides = {}, remove = []) {
  process.env = { ...BASE_ENV, ...overrides };
  for (const name of remove) delete process.env[name];
  let env;
  jest.resetModules();
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  return env;
}

describe('config/env: autenticación', () => {
  let consoleError;

  beforeEach(() => {
    jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  const logged = () => consoleError.mock.calls.flat().join('\n');

  test('valores públicos por defecto y COOKIE_SECURE=false fuera de producción', () => {
    const env = loadEnv({}, ['JWT_ISSUER', 'JWT_AUDIENCE', 'COOKIE_SECURE']);
    expect(env).toMatchObject({ JWT_ISSUER: 'seguria-api', JWT_AUDIENCE: 'seguria-web', COOKIE_SECURE: false });
  });

  test('COOKIE_SECURE solo acepta las cadenas exactas true o false', () => {
    expect(loadEnv({ COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
    for (const value of ['1', 'yes', 'TRUE', 'false ', '']) {
      expect(() => loadEnv({ COOKIE_SECURE: value })).toThrow('process.exit(1)');
    }
    expect(logged()).toContain('COOKIE_SECURE');
  });

  test.each(['JWT_ACCESS_SECRET', 'CSRF_SECRET'])('%s es obligatorio y no tiene valor por defecto', (name) => {
    expect(() => loadEnv({}, [name])).toThrow('process.exit(1)');
    expect(logged()).toContain(name);
  });

  test.each([
    ['demasiado corto (31 bytes)', secret(31)],
    ['base64 con relleno', `${secret(32)}=`],
    ['caracteres fuera de base64url', `${secret(32).slice(0, 42)}+`],
    ['marcador repetitivo', 'A'.repeat(43)],
    ['texto de ejemplo', 'cambiar-este-secreto-por-uno-real-de-32-bytes'],
  ])('rechaza JWT_ACCESS_SECRET %s sin mostrar su valor', (_, value) => {
    expect(() => loadEnv({ JWT_ACCESS_SECRET: value })).toThrow('process.exit(1)');
    expect(logged()).toContain('JWT_ACCESS_SECRET');
    expect(logged()).not.toContain(value);
  });

  test('acepta secretos de 32 a 96 bytes', () => {
    expect(loadEnv({ JWT_ACCESS_SECRET: secret(64), CSRF_SECRET: secret(96) }).CSRF_SECRET).toHaveLength(128);
  });

  test('las claves de cifrado de póliza deben configurarse como un par de 32 bytes', () => {
    const encryption = secret();
    const hmac = secret();
    expect(loadEnv({ POLICY_NUMBER_ENCRYPTION_KEY: encryption, POLICY_NUMBER_HMAC_KEY: hmac })).toMatchObject({
      POLICY_NUMBER_ENCRYPTION_KEY: encryption,
      POLICY_NUMBER_HMAC_KEY: hmac,
    });
    expect(() => loadEnv({ POLICY_NUMBER_ENCRYPTION_KEY: encryption }, ['POLICY_NUMBER_HMAC_KEY'])).toThrow(
      'process.exit(1)',
    );
    expect(logged()).toContain('ambas claves');
    expect(logged()).not.toContain(encryption);
  });

  test('rechaza claves de póliza con formato inválido sin imprimir su contenido', () => {
    const invalid = 'not-a-base64url-key';
    expect(() => loadEnv({ POLICY_NUMBER_ENCRYPTION_KEY: invalid, POLICY_NUMBER_HMAC_KEY: secret() })).toThrow(
      'process.exit(1)',
    );
    expect(logged()).toContain('POLICY_NUMBER_ENCRYPTION_KEY');
    expect(logged()).not.toContain(invalid);
  });

  test('el almacenamiento documental admite una ruta absoluta externa y rechaza rutas relativas o del repo', () => {
    expect(
      loadEnv({ DOCUMENT_STORAGE_PATH: path.join(os.tmpdir(), 'seguria-private-test') }).DOCUMENT_STORAGE_PATH,
    ).toBe(path.join(os.tmpdir(), 'seguria-private-test'));
    expect(() => loadEnv({ DOCUMENT_STORAGE_PATH: 'relative-storage' })).toThrow('process.exit(1)');
    expect(logged()).toContain('DOCUMENT_STORAGE_PATH');
    const repositoryPath = path.resolve(__dirname, '../../../', 'private-storage');
    expect(() => loadEnv({ DOCUMENT_STORAGE_PATH: repositoryPath })).toThrow('process.exit(1)');
  });

  test('HOST 0.0.0.0 se rechaza fuera de demo y producción', () => {
    expect(() => loadEnv({ HOST: '0.0.0.0' })).toThrow('process.exit(1)');
    expect(logged()).toContain('HOST=0.0.0.0');
  });

  test('exige secretos independientes', () => {
    const shared = secret();
    expect(() => loadEnv({ JWT_ACCESS_SECRET: shared, CSRF_SECRET: shared })).toThrow('process.exit(1)');
    expect(logged()).toContain('independientes');
    expect(logged()).not.toContain(shared);
  });

  test.each([{ NODE_ENV: 'production' }, { APP_ENV: 'production' }])(
    'producción exige COOKIE_SECURE=true (%o)',
    (target) => {
      expect(() => loadEnv({ ...target, COOKIE_SECURE: 'false' })).toThrow('process.exit(1)');
      expect(logged()).toContain('COOKIE_SECURE=true');
    },
  );

  test('rechaza identificadores públicos con formato inválido', () => {
    expect(() => loadEnv({ JWT_ISSUER: 'Emisor Inválido' })).toThrow('process.exit(1)');
    expect(logged()).toContain('JWT_ISSUER');
  });
});
