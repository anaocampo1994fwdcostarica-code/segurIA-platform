// Guardas del entorno remoto de demostración (ADR 0020). Sin red ni base real.
const {
  DEMO_IDENTITY_SQL,
  assertDemoRuntimeIdentity,
  checkDemoIdentity,
  checkDemoTarget,
  checkEnvironmentTarget,
  checkLocalCliTarget,
  demoMarker,
  isSupabaseHost,
} = require('../../src/config/environment-guard');

const REF = 'abcdefghijklmnopqrst';
const OTHER_REF = 'tsrqponmlkjihgfedcba';
const POOLER = 'aws-0-us-west-2.pooler.supabase.com';

const target = (overrides = {}) => ({
  nodeEnv: 'production',
  appEnv: 'demo',
  database: 'postgres',
  host: POOLER,
  user: `seguria_demo_app.${REF}`,
  role: 'app',
  projectRef: REF,
  ...overrides,
});

describe('checkDemoTarget', () => {
  test('session pooler con usuario <rol>.<ref> es válido (app y migrador)', () => {
    expect(checkEnvironmentTarget(target())).toEqual([]);
    expect(checkDemoTarget(target({ role: 'migrator', user: `seguria_demo_migrator.${REF}` }))).toEqual([]);
  });

  test('conexión directa db.<ref>.supabase.co con usuario sin sufijo es válida', () => {
    expect(checkDemoTarget(target({ host: `db.${REF}.supabase.co`, user: 'seguria_demo_app' }))).toEqual([]);
  });

  test.each([
    ['NODE_ENV distinto de production', { nodeEnv: 'development' }, /NODE_ENV=production/],
    ['base distinta de postgres', { database: 'seguria_dev' }, /DB_NAME=postgres/],
    ['ref con formato inválido', { projectRef: 'ABC' }, /SUPABASE_PROJECT_REF/],
    ['ref ausente', { projectRef: undefined }, /SUPABASE_PROJECT_REF/],
    ['host no Supabase', { host: 'db.example.com' }, /session pooler/],
    ['host loopback', { host: '127.0.0.1' }, /session pooler/],
    ['host ausente', { host: undefined }, /session pooler/],
    ['usuario del pooler sin ref', { user: 'seguria_demo_app' }, /<SUPABASE_PROJECT_REF>/],
    ['usuario del pooler con OTRO ref', { user: `seguria_demo_app.${OTHER_REF}` }, /<SUPABASE_PROJECT_REF>/],
    ['usuario de otro rol', { user: `seguria_demo_migrator.${REF}` }, /seguria_demo_app/],
    [
      'host directo de OTRO proyecto',
      { host: `db.${OTHER_REF}.supabase.co`, user: 'seguria_demo_app' },
      /no corresponde/,
    ],
    ['host directo con usuario con sufijo', { host: `db.${REF}.supabase.co` }, /conexión directa/],
  ])('rechaza %s', (_name, overrides, message) => {
    const problems = checkDemoTarget(target(overrides));
    expect(problems.join('\n')).toMatch(message);
  });
});

describe('hosts fuera de demo', () => {
  test.each(['127.0.0.1', 'localhost', 'LOCALHOST', '::1', undefined])('acepta loopback %s', (host) => {
    expect(
      checkEnvironmentTarget({
        nodeEnv: 'development',
        database: 'seguria_dev',
        user: 'seguria_app',
        role: 'app',
        host,
      }),
    ).toEqual([]);
  });

  test.each([
    [POOLER, /Supabase/],
    [`db.${REF}.supabase.co`, /Supabase/],
    ['supabase.co', /Supabase/],
    ['10.0.0.5', /loopback/],
    ['db.example.com', /loopback/],
  ])('rechaza %s en desarrollo, manual, test y production', (host, message) => {
    for (const ctx of [
      { nodeEnv: 'development', database: 'seguria_dev', user: 'seguria_app' },
      { nodeEnv: 'development', appEnv: 'manual', database: 'seguria_manual', user: 'seguria_manual_app' },
      { nodeEnv: 'test', database: 'seguria_test', user: 'seguria_test_app' },
      { nodeEnv: 'production', appEnv: 'production', database: 'seguria_prod', user: 'seguria_app' },
    ]) {
      expect(checkEnvironmentTarget({ ...ctx, role: 'app', host }).join('\n')).toMatch(message);
    }
  });

  test('isSupabaseHost reconoce .co y .com, no dominios parecidos', () => {
    expect(isSupabaseHost(POOLER)).toBe(true);
    expect(isSupabaseHost('x.supabase.co.')).toBe(true);
    expect(isSupabaseHost('supabase.co.evil.example')).toBe(false);
    expect(isSupabaseHost(undefined)).toBe(false);
  });
});

describe('checkLocalCliTarget (database.js, database.test.js y seeders)', () => {
  test('loopback sin demo es válido', () => {
    expect(checkLocalCliTarget({ appEnv: 'development', host: '127.0.0.1' })).toEqual([]);
    expect(checkLocalCliTarget({ appEnv: undefined, host: 'localhost' })).toEqual([]);
  });

  test('rechaza APP_ENV=demo y hosts remotos o ausentes', () => {
    expect(checkLocalCliTarget({ appEnv: 'demo', host: '127.0.0.1' })).toEqual([expect.stringMatching(/db:demo/)]);
    expect(checkLocalCliTarget({ appEnv: 'development', host: POOLER })).toEqual([expect.stringMatching(/loopback/)]);
    expect(checkLocalCliTarget({ host: undefined })).toHaveLength(1);
  });
});

describe('checkDemoIdentity', () => {
  const identity = (overrides = {}) => ({
    database: 'postgres',
    currentUser: 'seguria_demo_app',
    sessionUser: 'seguria_demo_app',
    currentSchema: 'seguria',
    marker: `seguria:demo:${REF}`,
    ...overrides,
  });

  test('identidad correcta → sin problemas', () => {
    expect(demoMarker(REF)).toBe(`seguria:demo:${REF}`);
    expect(checkDemoIdentity(identity(), 'app', REF)).toEqual([]);
  });

  test.each([
    ['base', { database: 'seguria_dev' }, /current_database/],
    ['current_user', { currentUser: 'postgres' }, /current_user/],
    ['session_user', { sessionUser: 'postgres' }, /session_user/],
    ['esquema (search_path)', { currentSchema: 'public' }, /current_schema/],
    ['marcador ausente', { marker: null }, /marcador/],
    ['marcador de otro proyecto', { marker: `seguria:demo:${OTHER_REF}` }, /marcador/],
    ['marcador manual', { marker: 'seguria:manual' }, /marcador/],
  ])('rechaza %s incompatible', (_name, overrides, message) => {
    expect(checkDemoIdentity(identity(overrides), 'app', REF).join('\n')).toMatch(message);
  });

  test('el migrador no puede usar la identidad de la app ni al revés', () => {
    expect(checkDemoIdentity(identity(), 'migrator', REF)).toHaveLength(2);
  });

  test('ref esperado inválido o identidad vacía se rechazan', () => {
    expect(checkDemoIdentity(identity({ marker: 'seguria:demo:undefined' }), 'app', undefined).join()).toMatch(
      /marcador/,
    );
    expect(checkDemoIdentity(undefined, 'app', REF)).toHaveLength(5);
  });

  test('DEMO_IDENTITY_SQL lee base, roles, esquema y COMMENT ON SCHEMA (no pg_database)', () => {
    expect(DEMO_IDENTITY_SQL).toMatch(/current_database\(\)/);
    expect(DEMO_IDENTITY_SQL).toMatch(/session_user/);
    expect(DEMO_IDENTITY_SQL).toMatch(/current_schema\(\)/);
    expect(DEMO_IDENTITY_SQL).toMatch(/obj_description\(to_regnamespace\('seguria'\)::oid, 'pg_namespace'\)/);
    expect(DEMO_IDENTITY_SQL).not.toMatch(/shobj_description|seguria_meta/);
  });

  test('assertDemoRuntimeIdentity falla cerrado ante identidad incorrecta', async () => {
    const ok = { query: jest.fn().mockResolvedValue([[identity()]]) };
    await expect(assertDemoRuntimeIdentity(ok, REF)).resolves.toBeUndefined();
    expect(ok.query).toHaveBeenCalledWith(DEMO_IDENTITY_SQL);
    const bad = { query: jest.fn().mockResolvedValue([[identity({ marker: null })]]) };
    await expect(assertDemoRuntimeIdentity(bad, REF)).rejects.toThrow(/Identidad de base demo rechazada/);
    const broken = { query: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) };
    await expect(assertDemoRuntimeIdentity(broken, REF)).rejects.toThrow('ECONNREFUSED');
  });
});
