// Runner de migraciones del entorno demo (ADR 0020). Lista blanca:
//   migrate | migrate:status | migrate:undo --confirm=<SUPABASE_PROJECT_REF>
// Nunca undo:all, seeders ni argumentos libres para sequelize-cli.
const { spawn } = require('node:child_process');
const path = require('node:path');
const { assertDemoMigrationIdentity, loadDemoMigrationEnv } = require('./demo-migration-config');

const OPERATIONS = Object.freeze({
  migrate: 'db:migrate',
  'migrate:status': 'db:migrate:status',
  'migrate:undo': 'db:migrate:undo',
});
const USAGE = 'Uso: node src/config/run-demo-migration.js <migrate|migrate:status|migrate:undo --confirm=<ref>>';

function isKnownOperation(args) {
  return args.length >= 1 && Object.hasOwn(OPERATIONS, args[0]);
}

/**
 * @param {string[]} args argumentos del usuario
 * @param {string} expectedRef proyecto esperado (de .env.demo.migrations)
 * @returns {{ args?: string[], error?: string }}
 */
function operationArgs(args, expectedRef) {
  if (!isKnownOperation(args)) return { error: USAGE };
  const [operation, ...extra] = args;
  if (operation === 'migrate:undo') {
    if (extra.length !== 1 || extra[0] !== `--confirm=${expectedRef}`) {
      return { error: 'migrate:undo exige --confirm=<SUPABASE_PROJECT_REF> igual al proyecto esperado' };
    }
  } else if (extra.length > 0) {
    return { error: USAGE };
  }
  return {
    args: [OPERATIONS[operation], '--config', path.resolve(__dirname, 'database.demo.js'), '--env', 'demo'],
  };
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const { load = loadDemoMigrationEnv, assertIdentity = assertDemoMigrationIdentity, run = spawn } = deps;
  if (!isKnownOperation(argv)) return fail(USAGE);
  let config;
  try {
    config = load();
  } catch (error) {
    return fail(error.message);
  }
  const parsed = operationArgs(argv, config.SUPABASE_PROJECT_REF);
  if (parsed.error) return fail(parsed.error);
  try {
    await assertIdentity(config);
  } catch (error) {
    return fail(error.message);
  }
  const cli = require.resolve('sequelize-cli/lib/sequelize');
  // La precarga evita el CREATE SCHEMA de sequelize-cli (requiere CREATE sobre la base); ver el módulo.
  const preload = path.resolve(__dirname, 'demo-migration-preload.js');
  const child = run(process.execPath, ['-r', preload, cli, ...parsed.args], {
    cwd: path.resolve(__dirname, '..', '..'),
    env: { ...process.env, SEGURIA_DEMO_MIGRATION_CHILD: '1' },
    shell: false,
    stdio: 'inherit',
  });
  child.on('error', (error) => fail(`No se pudo ejecutar Sequelize CLI: ${error.message}`));
  child.on('exit', (code, signal) => {
    process.exitCode = typeof code === 'number' ? code : 1;
    if (signal) console.error(`Sequelize CLI terminó por ${signal}.`);
  });
  return undefined;
}

/* istanbul ignore next -- punto de entrada del proceso */
if (require.main === module) main().catch((error) => fail(error.message));

module.exports = { OPERATIONS, main, operationArgs };
