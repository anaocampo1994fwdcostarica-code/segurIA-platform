// Contrato del preload con las versiones INSTALADAS de sequelize-cli/Sequelize/Umzug (ADR 0020, enmienda).
// Ejecuta el sequelize-cli real en un proceso hijo con un `pg` simulado: sin red ni Supabase.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const backend = path.resolve(__dirname, '..', '..');
const preload = path.join(backend, 'src', 'config', 'demo-migration-preload.js');
const cli = require.resolve('sequelize-cli/lib/sequelize');
const config = path.join(backend, 'tests', 'support', 'demo-migrator', 'config.js');
const pkg = (name) => require(`${name}/package.json`).version;
const manifest = require('../../package.json');
const direct = { ...manifest.devDependencies, ...manifest.dependencies };

// Versiones sobre las que se validó el contrato. Cambiarlas exige revalidar (ver docs/despliegue).
const VALIDATED = { sequelize: '6.37.8', 'sequelize-cli': '6.6.5', umzug: '2.3.0' };

function runCli(command, { withPreload = true, extraEnv = {} } = {}) {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-fakepg-')), 'queries.log');
  fs.writeFileSync(log, '');
  const args = [...(withPreload ? ['-r', preload] : []), cli, command, '--config', config, '--env', 'demo'];
  const result = spawnSync(process.execPath, args, {
    cwd: backend,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      FAKE_PG_LOG: log,
      SEGURIA_DEMO_MIGRATION_CHILD: withPreload ? '1' : '0',
      ...extraEnv,
    },
  });
  const queries = fs.readFileSync(log, 'utf8');
  fs.rmSync(path.dirname(log), { recursive: true, force: true });
  return { ...result, queries };
}

describe('contrato del preload con las dependencias instaladas', () => {
  test('versiones instaladas = validadas y fijadas exactas en package.json', () => {
    expect(pkg('sequelize')).toBe(VALIDATED.sequelize);
    expect(pkg('sequelize-cli')).toBe(VALIDATED['sequelize-cli']);
    expect(pkg('umzug')).toBe(VALIDATED.umzug);
    expect(direct.sequelize).toBe(VALIDATED.sequelize);
    expect(direct['sequelize-cli']).toBe(VALIDATED['sequelize-cli']);
  });

  test('control negativo: SIN precarga, el CLI real emite CREATE SCHEMA (causa original)', () => {
    const r = runCli('db:migrate:status', { withPreload: false });
    expect(r.queries).toMatch(/CREATE SCHEMA IF NOT EXISTS "seguria_meta"/);
  });

  test.each(['db:migrate:status', 'db:migrate', 'db:migrate:undo'])(
    'CLI real %s con precarga: verifica el esquema y nunca emite CREATE SCHEMA',
    (command) => {
      const r = runCli(command);
      expect(r.queries).toMatch(/FROM pg_namespace/);
      expect(r.queries).not.toMatch(/CREATE SCHEMA/i);
    },
  );

  test('esquema no provisionado: el CLI real falla sin intentar crearlo', () => {
    const r = runCli('db:migrate:status', { extraEnv: { FAKE_PG_SCHEMA_MISSING: '1' } });
    expect(r.status).not.toBe(0);
    expect(r.queries).not.toMatch(/CREATE SCHEMA/i);
    expect(`${r.stdout}${r.stderr}`).toMatch(/no está provisionado/);
  });

  test('esquema fuera de la lista blanca: el CLI real falla antes de consultar la base', () => {
    const r = runCli('db:migrate:status', { extraEnv: { FAKE_PG_META_SCHEMA: 'otro_esquema' } });
    expect(r.status).not.toBe(0);
    expect(r.queries).not.toMatch(/pg_namespace|CREATE SCHEMA/i);
    expect(`${r.stdout}${r.stderr}`).toMatch(/no autorizado/);
  });
});
