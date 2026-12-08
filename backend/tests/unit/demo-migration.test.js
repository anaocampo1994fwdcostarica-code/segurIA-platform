// Migraciones del entorno demo (ADR 0020): configuración, identidad y runner. Sin red ni archivos reales.
const { EventEmitter } = require('node:events');
const {
  assertDemoMigrationIdentity,
  buildDemoSequelizeConfig,
  loadDemoMigrationEnv,
} = require('../../src/config/demo-migration-config');
const { main, operationArgs, OPERATIONS } = require('../../src/config/run-demo-migration');
const {
  ALLOWED_SCHEMAS,
  CHECK_SQL,
  installProvisionedSchemaGuard,
} = require('../../src/config/demo-migration-preload');

const REF = 'abcdefghijklmnopqrst';
const FAKE_PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUZmFrZQ==\n-----END CERTIFICATE-----\n';
const validEnv = () => ({
  NODE_ENV: 'production',
  APP_ENV: 'demo',
  SUPABASE_PROJECT_REF: REF,
  DB_HOST: 'aws-0-us-west-2.pooler.supabase.com',
  DB_PORT: '5432',
  DB_NAME: 'postgres',
  DB_MIGRATOR_USER: `seguria_demo_migrator.${REF}`,
  // Sintética: 43 caracteres Base64URL (formato del comando CSPRNG de la guía).
  DB_MIGRATOR_PASSWORD: 'hW5_eTr8YuIoP2aSdF6gHjK9lZxC-vBnM3qL7wE1rTy',
  DB_SSL_MODE: 'verify-full',
  DB_SSL_CA_PEM: FAKE_PEM,
});
const okLoader = () => ({ missing: [], conflicts: [], unexpected: [] });

describe('loadDemoMigrationEnv', () => {
  test('los errores de contraseña nunca incluyen el valor', () => {
    const weak = 'contrasena-debil-de-prueba';
    expect(() => loadDemoMigrationEnv({ ...validEnv(), DB_MIGRATOR_PASSWORD: weak }, okLoader)).toThrow(
      /DB_MIGRATOR_PASSWORD/,
    );
    try {
      loadDemoMigrationEnv({ ...validEnv(), DB_MIGRATOR_PASSWORD: weak }, okLoader);
    } catch (error) {
      expect(error.message).not.toContain(weak);
    }
  });

  test('misma contraseña para app y migrador se rechaza sin mostrarla', () => {
    const env = validEnv();
    expect(() => loadDemoMigrationEnv({ ...env, DB_APP_PASSWORD: env.DB_MIGRATOR_PASSWORD }, okLoader)).toThrow(
      /deben ser distintas/,
    );
  });

  test('configuración válida: congelada y con CA', () => {
    const config = loadDemoMigrationEnv(validEnv(), okLoader);
    expect(Object.isFrozen(config)).toBe(true);
    expect(config.DB_SSL_CA).toBe(FAKE_PEM);
  });

  test('carga solo .env.demo.migrations de forma estricta', () => {
    const loader = jest.fn(okLoader);
    loadDemoMigrationEnv(validEnv(), loader);
    expect(loader.mock.calls[0][1]).toEqual(['.env.demo.migrations']);
  });

  test('archivo ausente o variables heredadas contradictorias → rechazo', () => {
    const loader = () => ({ missing: ['.env.demo.migrations'], conflicts: ['DB_HOST'], unexpected: ['PGPASSWORD'] });
    expect(() => loadDemoMigrationEnv(validEnv(), loader)).toThrow(/\.env\.demo\.migrations, DB_HOST, PGPASSWORD/);
  });

  test.each(['DB_APP_PASSWORD', 'DB_APP_USER', 'JWT_ACCESS_SECRET', 'CSRF_SECRET'])(
    'separación de roles: el migrador no recibe %s',
    (name) => {
      expect(() => loadDemoMigrationEnv({ ...validEnv(), [name]: 'x' }, okLoader)).toThrow(name);
    },
  );

  test.each([
    ['NODE_ENV', 'development'],
    ['APP_ENV', 'manual'],
    ['DB_PORT', '6543'],
    ['DB_NAME', 'seguria_dev'],
    ['DB_MIGRATOR_PASSWORD', 'corta'],
    ['DB_MIGRATOR_PASSWORD', 'synthetic-demo-migrator-pass'],
    ['DB_MIGRATOR_PASSWORD', 'Ab1'.repeat(15)],
    ['DB_MIGRATOR_PASSWORD', `${'hW5_eTr8YuIoP2aSdF6gHjK9lZxC-vBnM3qL7wE1rTy'}=`],
    ['DB_SSL_MODE', 'disable'],
    ['DB_SSL_MODE', 'require'],
  ])('rechaza %s=%s', (name, value) => {
    expect(() => loadDemoMigrationEnv({ ...validEnv(), [name]: value }, okLoader)).toThrow(name);
  });

  test.each([
    [{ DB_HOST: '127.0.0.1' }, /DB_HOST/],
    [{ DB_MIGRATOR_USER: `seguria_demo_app.${REF}` }, /usuario/],
    [{ DB_MIGRATOR_USER: 'seguria_demo_migrator' }, /usuario/],
    [{ SUPABASE_PROJECT_REF: 'tsrqponmlkjihgfedcba' }, /usuario/],
    [{ DB_SSL_CA_PEM: undefined }, /DB_SSL_CA_FILE o DB_SSL_CA_PEM/],
    [{ DB_SSL_CA_PEM: 'basura' }, /PEM/],
  ])('rechaza destino o TLS inseguro %#', (overrides, message) => {
    const env = { ...validEnv(), ...overrides };
    for (const [key, value] of Object.entries(overrides)) if (value === undefined) delete env[key];
    expect(() => loadDemoMigrationEnv(env, okLoader)).toThrow(message);
  });

  test('CA desde archivo usa el lector inyectado', () => {
    const env = { ...validEnv(), DB_SSL_CA_FILE: 'ca.crt' };
    delete env.DB_SSL_CA_PEM;
    expect(loadDemoMigrationEnv(env, okLoader, () => FAKE_PEM).DB_SSL_CA).toBe(FAKE_PEM);
  });
});

describe('buildDemoSequelizeConfig', () => {
  test('TLS verify-full, pool 1, seguria_meta y sin seeders', () => {
    const config = buildDemoSequelizeConfig(loadDemoMigrationEnv(validEnv(), okLoader));
    expect(config.dialectOptions.ssl).toEqual({
      ca: FAKE_PEM,
      rejectUnauthorized: true,
      servername: 'aws-0-us-west-2.pooler.supabase.com',
    });
    expect(config).toMatchObject({
      pool: { max: 1 },
      migrationStorageTableSchema: 'seguria_meta',
      seederStorage: 'none',
    });
  });

  test('database.demo.js expone solo el entorno demo', () => {
    let exported;
    jest.isolateModules(() => {
      jest.doMock('../../src/config/demo-migration-config', () => ({
        loadDemoMigrationEnv: () => ({ marker: true }),
        buildDemoSequelizeConfig: (cfg) => ({ built: cfg }),
      }));
      exported = require('../../src/config/database.demo');
    });
    expect(exported).toEqual({ demo: { built: { marker: true } } });
  });
});

describe('assertDemoMigrationIdentity', () => {
  const identity = {
    database: 'postgres',
    currentUser: 'seguria_demo_migrator',
    sessionUser: 'seguria_demo_migrator',
    currentSchema: 'seguria',
    marker: `seguria:demo:${REF}`,
  };
  function fakeClient(row) {
    const instances = [];
    class FakeClient {
      constructor(options) {
        this.options = options;
        this.end = jest.fn().mockResolvedValue();
        instances.push(this);
      }
      async connect() {}
      async query() {
        return { rows: [row] };
      }
    }
    return { FakeClient, instances };
  }

  test('identidad correcta con TLS verify-full', async () => {
    const config = loadDemoMigrationEnv(validEnv(), okLoader);
    const { FakeClient, instances } = fakeClient(identity);
    await assertDemoMigrationIdentity(config, FakeClient);
    expect(instances[0].options.ssl).toMatchObject({ rejectUnauthorized: true });
    expect(instances[0].end).toHaveBeenCalled();
  });

  test('un error al cerrar la conexión no oculta el resultado', async () => {
    const config = loadDemoMigrationEnv(validEnv(), okLoader);
    const { FakeClient, instances } = fakeClient(identity);
    const promise = assertDemoMigrationIdentity(config, function Wrapped(options) {
      const client = new FakeClient(options);
      client.end = jest.fn().mockRejectedValue(new Error('cierre'));
      return client;
    });
    await expect(promise).resolves.toBeUndefined();
    expect(instances).toHaveLength(1);
  });

  test('identidad de la app o marcador ajeno → rechazo y conexión cerrada', async () => {
    const config = loadDemoMigrationEnv(validEnv(), okLoader);
    for (const row of [
      { ...identity, currentUser: 'seguria_demo_app', sessionUser: 'seguria_demo_app' },
      { ...identity, marker: 'seguria:demo:tsrqponmlkjihgfedcba' },
    ]) {
      const { FakeClient, instances } = fakeClient(row);
      await expect(assertDemoMigrationIdentity(config, FakeClient)).rejects.toThrow(/Identidad demo rechazada/);
      expect(instances[0].end).toHaveBeenCalled();
    }
  });
});

describe('run-demo-migration (lista blanca)', () => {
  test('operaciones permitidas: migrate, migrate:status, migrate:undo (nunca undo:all)', () => {
    expect(Object.keys(OPERATIONS)).toEqual(['migrate', 'migrate:status', 'migrate:undo']);
    expect(Object.values(OPERATIONS).join()).not.toMatch(/all|seed/);
    expect(operationArgs(['migrate'], REF).args).toEqual([
      'db:migrate',
      '--config',
      expect.stringMatching(/database\.demo\.js$/),
      '--env',
      'demo',
    ]);
    expect(operationArgs(['migrate:status'], REF).args[0]).toBe('db:migrate:status');
  });

  test.each([
    [[]],
    [['migrate:undo:all']],
    [['db:migrate:undo:all']],
    [['seed']],
    [['migrate', '--to', 'x']],
    [['migrate:status', '--confirm=abcdefghijklmnopqrst']],
  ])('rechaza %p', (args) => {
    expect(operationArgs(args, REF).error).toBeDefined();
  });

  test('undo exige --confirm igual al proyecto esperado', () => {
    expect(operationArgs(['migrate:undo'], REF).error).toMatch(/--confirm/);
    expect(operationArgs(['migrate:undo', '--confirm=tsrqponmlkjihgfedcba'], REF).error).toMatch(/--confirm/);
    expect(operationArgs(['migrate:undo', `--confirm=${REF}`, '--name', 'x'], REF).error).toMatch(/--confirm/);
    expect(operationArgs(['migrate:undo', `--confirm=${REF}`], REF).args[0]).toBe('db:migrate:undo');
  });

  describe('main', () => {
    let consoleError;
    beforeEach(() => {
      consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      process.exitCode = undefined;
    });

    const config = { SUPABASE_PROJECT_REF: REF };

    test('operación desconocida: no carga configuración', async () => {
      const load = jest.fn();
      await main(['migrate:undo:all'], { load });
      expect(load).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });

    test('configuración rechazada o undo sin confirmación: no conecta ni ejecuta', async () => {
      const assertIdentity = jest.fn();
      const run = jest.fn();
      await main(['migrate'], {
        load: () => {
          throw new Error('Configuración demo insegura');
        },
        assertIdentity,
        run,
      });
      await main(['migrate:undo'], { load: () => config, assertIdentity, run });
      expect(assertIdentity).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
      expect(consoleError.mock.calls.flat().join()).toMatch(/insegura[\s\S]*--confirm/);
    });

    test('identidad rechazada: no ejecuta sequelize-cli', async () => {
      const run = jest.fn();
      await main(['migrate:status'], {
        load: () => config,
        assertIdentity: () => Promise.reject(new Error('Identidad demo rechazada')),
        run,
      });
      expect(run).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });

    test('flujo válido: ejecuta sequelize-cli sin shell y propaga el código de salida', async () => {
      const child = new EventEmitter();
      const run = jest.fn(() => child);
      await main(['migrate:undo', `--confirm=${REF}`], { load: () => config, assertIdentity: async () => {}, run });
      const [, argv, options] = run.mock.calls[0];
      expect(argv).toContain('db:migrate:undo');
      expect(options.shell).toBe(false);
      // Regresión: la precarga evita el CREATE SCHEMA que exige CREATE sobre la base.
      expect(argv.slice(0, 2)).toEqual(['-r', expect.stringMatching(/demo-migration-preload.js$/)]);
      expect(options.env.SEGURIA_DEMO_MIGRATION_CHILD).toBe('1');
      child.emit('exit', 0, null);
      expect(process.exitCode).toBe(0);
      child.emit('exit', null, 'SIGTERM');
      expect(process.exitCode).toBe(1);
      child.emit('error', new Error('spawn'));
      expect(consoleError.mock.calls.flat().join()).toMatch(/SIGTERM[\s\S]*spawn/);
    });
  });
});

describe('precarga: sin CREATE SCHEMA desde sequelize-cli (permission denied for database)', () => {
  const makeSequelize = (rows) => {
    const queries = [];
    class FakeSequelize {
      async createSchema() {
        queries.push('CREATE SCHEMA IF NOT EXISTS');
      }
      async query(sql, options) {
        queries.push(sql);
        this.lastOptions = options;
        return rows;
      }
    }
    return { FakeSequelize, queries };
  };

  test('esquema provisionado con USAGE y CREATE: solo lectura, nunca emite CREATE SCHEMA', async () => {
    const { FakeSequelize, queries } = makeSequelize([
      { schema_exists: 'seguria_meta', can_use: true, can_create: true },
    ]);
    installProvisionedSchemaGuard(FakeSequelize);
    const instance = new FakeSequelize();
    await expect(instance.createSchema('seguria_meta')).resolves.toBeUndefined();
    expect(queries).toEqual([CHECK_SQL]);
    expect(queries.join()).not.toMatch(/CREATE SCHEMA/i);
    expect(instance.lastOptions.bind).toEqual(['seguria_meta']);
  });

  test('esquema inexistente o sin privilegios: error explícito, sin crearlo', async () => {
    const missing = makeSequelize([]);
    installProvisionedSchemaGuard(missing.FakeSequelize);
    await expect(new missing.FakeSequelize().createSchema('seguria_meta')).rejects.toThrow(/no está provisionado/);
    const noPriv = makeSequelize([{ schema_exists: 'seguria_meta', can_use: true, can_create: false }]);
    installProvisionedSchemaGuard(noPriv.FakeSequelize);
    await expect(new noPriv.FakeSequelize().createSchema('seguria_meta')).rejects.toThrow(/USAGE y CREATE/);
    expect([...missing.queries, ...noPriv.queries].join()).not.toMatch(/CREATE SCHEMA/i);
  });

  test('lista blanca: solo seguria_meta y congelada', () => {
    expect(ALLOWED_SCHEMAS).toEqual(['seguria_meta']);
    expect(Object.isFrozen(ALLOWED_SCHEMAS)).toBe(true);
  });

  test.each([
    'public',
    'seguria',
    'pg_catalog',
    'information_schema',
    'SEGURIA_META',
    ' seguria_meta',
    'seguria_meta;',
    '',
    'x"; DROP SCHEMA seguria; --',
  ])('esquema %p rechazado antes de consultar la base', async (schema) => {
    const { FakeSequelize, queries } = makeSequelize([{ schema_exists: 'x', can_use: true, can_create: true }]);
    installProvisionedSchemaGuard(FakeSequelize);
    await expect(new FakeSequelize().createSchema(schema)).rejects.toThrow(/no autorizado/);
    expect(queries).toEqual([]);
  });

  test.each([undefined, null, 42, {}, ['seguria_meta'], Symbol('s')])(
    'valor inválido %p rechazado antes de consultar',
    async (value) => {
      const { FakeSequelize, queries } = makeSequelize([]);
      installProvisionedSchemaGuard(FakeSequelize);
      await expect(new FakeSequelize().createSchema(value)).rejects.toThrow(/no autorizado/);
      expect(queries).toEqual([]);
    },
  );

  test('CHECK_SQL es solo lectura', () => {
    expect(CHECK_SQL).toMatch(/^SELECT/);
    expect(CHECK_SQL).not.toMatch(/b(CREATEs+(SCHEMA|TABLE)|ALTER|INSERT|UPDATE|DELETE|DROP)b/i);
  });

  test('con el Sequelize real instalado, createSchema se sustituye y no genera DDL', async () => {
    const { Sequelize } = require('sequelize');
    const original = Sequelize.prototype.createSchema;
    try {
      installProvisionedSchemaGuard(Sequelize);
      const sequelize = new Sequelize('postgres://u:p@localhost:1/db', { logging: false });
      const spy = jest
        .spyOn(sequelize, 'query')
        .mockResolvedValue([{ schema_exists: 'x', can_use: true, can_create: true }]);
      await sequelize.createSchema('seguria_meta');
      expect(spy.mock.calls[0][0]).toBe(CHECK_SQL);
    } finally {
      Sequelize.prototype.createSchema = original;
    }
  });
});
