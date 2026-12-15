// Validación del servidor con APP_ENV=demo (ADR 0020). Variables sintéticas, sin red.
const { checkDemoServerConfig, httpsOrigin } = require('../../src/config/demo-config');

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
  // Sintética: 43 caracteres Base64URL, mismo formato que el comando CSPRNG de la guía.
  DB_APP_PASSWORD: 'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaUe6NqKtVb1oXi',
  DB_POOL_MAX: '5',
  DB_SSL_MODE: 'verify-full',
  DB_SSL_CA_PEM: FAKE_PEM.replace(/\n/g, '\\n'),
  SUPABASE_PROJECT_REF: REF,
  COOKIE_SECURE: 'true',
  APP_PUBLIC_URL: 'https://seguria-demo.example.test',
  CORS_ALLOWED_ORIGINS: 'https://seguria-demo.example.test',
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

describe('config/env con APP_ENV=demo', () => {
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

  test('IA y almacenamiento remoto quedan apagados salvo habilitación explícita', () => {
    const env = loadEnv();
    expect(env).toMatchObject({ AI_DEMO_ENABLED: false, DOCUMENT_STORAGE_DRIVER: 'local', LLM_PROVIDER: 'disabled' });
  });

  test('IA en demo: solo con activación explícita y límites reducidos', () => {
    const ai = {
      LLM_PROVIDER: 'simulated',
      AI_DEMO_ENABLED: 'true',
      AI_DAILY_LIMIT: '20',
      AI_RATE_LIMIT_PER_MINUTE: '5',
    };
    expect(loadEnv(ai).LLM_PROVIDER).toBe('simulated');
    expect(() => loadEnv({ ...ai, AI_DEMO_ENABLED: 'false' })).toThrow('process.exit(1)');
    expect(() => loadEnv({ ...ai, AI_DAILY_LIMIT: '60' })).toThrow('process.exit(1)');
  });

  test('configuración demo completa: válida, CA normalizada y cookies Secure', () => {
    const env = loadEnv();
    expect(env).toMatchObject({ APP_ENV: 'demo', HOST: '0.0.0.0', COOKIE_SECURE: true, DB_SSL_CA: FAKE_PEM });
  });

  test.each([
    ['NODE_ENV=development', { NODE_ENV: 'development' }, /NODE_ENV/],
    ['COOKIE_SECURE=false', { COOKIE_SECURE: 'false' }, /COOKIE_SECURE/],
    ['APP_PUBLIC_URL http', { APP_PUBLIC_URL: 'http://seguria-demo.example.test' }, /APP_PUBLIC_URL/],
    ['CORS http', { CORS_ALLOWED_ORIGINS: 'http://seguria-demo.example.test' }, /CORS_ALLOWED_ORIGINS/],
    ['CORS sin el origen público', { CORS_ALLOWED_ORIGINS: 'https://otro.example.test' }, /CORS_ALLOWED_ORIGINS/],
    ['captura manual habilitada', { MANUAL_CAPTURE_ENABLED: 'true' }, /captura manual|MANUAL_CAPTURE_ENABLED/],
    ['DB_SSL_MODE=disable', { DB_SSL_MODE: 'disable' }, /DB_SSL_MODE/],
    ['DB_SSL_MODE=require', { DB_SSL_MODE: 'require' }, /DB_SSL_MODE/],
    ['DB_SSL_MODE=no-verify', { DB_SSL_MODE: 'no-verify' }, /DB_SSL_MODE/],
    ['CA con forma inválida', { DB_SSL_CA_PEM: 'basura' }, /PEM/],
    ['DB_POOL_MAX alto', { DB_POOL_MAX: '20' }, /DB_POOL_MAX/],
    ['host loopback', { DB_HOST: '127.0.0.1' }, /DB_HOST/],
    ['host no Supabase', { DB_HOST: 'db.example.com' }, /DB_HOST/],
    ['usuario sin ref', { DB_APP_USER: 'seguria_demo_app' }, /usuario/],
    ['usuario migrador en el servidor', { DB_APP_USER: `seguria_demo_migrator.${REF}` }, /usuario/],
    ['ref inválido', { SUPABASE_PROJECT_REF: 'corto' }, /SUPABASE_PROJECT_REF/],
    ['base distinta', { DB_NAME: 'seguria_dev' }, /DB_NAME/],
    ['contraseña app corta', { DB_APP_PASSWORD: 'Corta-123' }, /DB_APP_PASSWORD/],
    [
      'contraseña app con símbolos fuera de Base64URL',
      { DB_APP_PASSWORD: `${'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaUe6NqKtVb1oXi'}!` },
      /DB_APP_PASSWORD/,
    ],
    ['contraseña app trivial repetida', { DB_APP_PASSWORD: 'aB'.repeat(20) }, /DB_APP_PASSWORD/],
    [
      'contraseña app solo minúsculas',
      { DB_APP_PASSWORD: 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopq' },
      /DB_APP_PASSWORD/,
    ],
  ])('rechaza %s', (_name, overrides, message) => {
    expect(() => loadEnv(overrides)).toThrow('process.exit(1)');
    expect(logged()).toMatch(message);
    expect(logged()).not.toContain('MIIB');
    if (overrides.DB_APP_PASSWORD) expect(logged()).not.toContain(overrides.DB_APP_PASSWORD);
  });

  test('rechaza CA ausente y CORS ausente', () => {
    expect(() => loadEnv({}, ['DB_SSL_CA_PEM', 'CORS_ALLOWED_ORIGINS'])).toThrow('process.exit(1)');
    expect(logged()).toMatch(/DB_SSL_CA_FILE o DB_SSL_CA_PEM/);
    expect(logged()).toMatch(/CORS_ALLOWED_ORIGINS es obligatorio/);
  });

  test('secretos JWT y CSRF iguales se rechazan también en demo', () => {
    expect(() => loadEnv({ CSRF_SECRET: BASE_ENV.JWT_ACCESS_SECRET })).toThrow('process.exit(1)');
    expect(logged()).toMatch(/independientes/);
  });

  test('secretos débiles se rechazan en demo', () => {
    expect(() => loadEnv({ JWT_ACCESS_SECRET: 'a'.repeat(43) })).toThrow('process.exit(1)');
    expect(logged()).toContain('JWT_ACCESS_SECRET');
  });

  test('el servidor demo no acepta credenciales del migrador', () => {
    expect(() => loadEnv({ DB_MIGRATOR_PASSWORD: 'x' })).toThrow('process.exit(1)');
    expect(logged()).toContain('DB_MIGRATOR_PASSWORD');
  });
});

describe('HOST y hosts remotos fuera de demo', () => {
  beforeEach(() => {
    jest.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    process.env = { ...BASE_ENV };
  });

  function loadPlain(overrides) {
    process.env = { ...BASE_ENV, ...overrides };
    let env;
    jest.isolateModules(() => {
      env = require('../../src/config/env');
    });
    return env;
  }

  test.each([
    { HOST: '0.0.0.0' },
    { DB_HOST: 'aws-0-us-west-2.pooler.supabase.com' },
    { DB_HOST: `db.${REF}.supabase.co` },
    { DB_HOST: '10.1.2.3' },
    { DB_SSL_MODE: 'verify-full' },
  ])('test/desarrollo rechaza %p', (overrides) => {
    expect(() => loadPlain(overrides)).toThrow('process.exit(1)');
  });

  test('local con valores por defecto: TLS deshabilitado y sin CA', () => {
    const env = loadPlain({});
    expect(env).toMatchObject({ DB_SSL_MODE: 'disable', DB_POOL_IDLE_MS: 10000, DB_POOL_ACQUIRE_MS: 10000 });
    expect(env.DB_SSL_CA).toBeUndefined();
  });
});

describe('connection.js aplica TLS verify-full solo en demo', () => {
  afterEach(() => {
    process.env = { ...BASE_ENV };
    jest.dontMock('sequelize');
  });

  function captureOptions(extra) {
    process.env = { ...BASE_ENV, ...extra };
    const Sequelize = jest.fn();
    let options;
    jest.isolateModules(() => {
      jest.doMock('sequelize', () => ({ Sequelize }));
      require('../../src/database/connection');
      [[, , , options]] = Sequelize.mock.calls;
    });
    return options;
  }

  test('demo: ssl con CA, rejectUnauthorized y servername', () => {
    const options = captureOptions(DEMO_ENV);
    expect(options.dialectOptions.ssl).toEqual({
      ca: FAKE_PEM,
      rejectUnauthorized: true,
      servername: DEMO_ENV.DB_HOST,
    });
    expect(options.pool.max).toBe(5);
  });

  test('local: sin clave ssl', () => {
    const options = captureOptions({});
    expect(options.dialectOptions).not.toHaveProperty('ssl');
  });
});

describe('demo-config puro', () => {
  test('httpsOrigin rechaza credenciales en la URL y URLs inválidas', () => {
    expect(httpsOrigin('https://u:p@x.example.test')).toBeNull();
    expect(httpsOrigin('no-url')).toBeNull();
    expect(httpsOrigin('https://x.example.test/ruta')).toBe('https://x.example.test');
  });

  test('reporta cada exigencia incumplida sin valores', () => {
    const problems = checkDemoServerConfig(
      {
        NODE_ENV: 'development',
        COOKIE_SECURE: false,
        MANUAL_CAPTURE_ENABLED: true,
        DB_SSL_MODE: 'disable',
        DB_POOL_MAX: 11,
        APP_PUBLIC_URL: 'http://x.example.test',
      },
      {},
    );
    expect(problems).toEqual([
      'NODE_ENV debe ser production',
      'COOKIE_SECURE debe ser true',
      'MANUAL_CAPTURE_ENABLED debe ser false',
      'DB_SSL_MODE debe ser verify-full',
      'DB_POOL_MAX no puede superar 10',
      'APP_PUBLIC_URL debe ser https',
      'CORS_ALLOWED_ORIGINS es obligatorio',
    ]);
  });

  test('CORS con ruta (no es un origen exacto) se rechaza', () => {
    const problems = checkDemoServerConfig(
      {
        NODE_ENV: 'production',
        COOKIE_SECURE: true,
        MANUAL_CAPTURE_ENABLED: false,
        DB_SSL_MODE: 'verify-full',
        DB_POOL_MAX: 1,
        APP_PUBLIC_URL: 'https://x.example.test',
      },
      { CORS_ALLOWED_ORIGINS: 'https://x.example.test/' },
    );
    expect(problems).toEqual(['CORS_ALLOWED_ORIGINS solo admite orígenes https exactos']);
  });
});
