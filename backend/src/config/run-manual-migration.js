const { spawn } = require('node:child_process');
const path = require('node:path');
const { assertManualMigrationIdentity, loadManualMigrationEnv } = require('./manual-migration-config');

const OPERATIONS = Object.freeze({
  migrate: ['db:migrate'],
  'migrate:undo': ['db:migrate:undo'],
  'migrate:status': ['db:migrate:status'],
});

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function operationArgs(args) {
  if (args.length !== 1 || !Object.hasOwn(OPERATIONS, args[0])) return null;
  return [...OPERATIONS[args[0]], '--config', path.resolve(__dirname, 'database.manual.js'), '--env', 'manual'];
}

async function main() {
  const args = process.argv.slice(2);
  const fixedArgs = operationArgs(args);
  if (!fixedArgs) {
    fail('Uso: node src/config/run-manual-migration.js <migrate|migrate:undo|migrate:status>');
    return;
  }

  let config;
  try {
    config = loadManualMigrationEnv();
    await assertManualMigrationIdentity(config);
  } catch (error) {
    fail(error.message);
    return;
  }

  const cli = require.resolve('sequelize-cli/lib/sequelize');
  const child = spawn(process.execPath, [cli, ...fixedArgs], {
    cwd: path.resolve(__dirname, '..', '..'),
    env: process.env,
    shell: false,
    stdio: 'inherit',
  });
  child.on('error', (error) => fail(`No se pudo ejecutar Sequelize CLI: ${error.message}`));
  child.on('exit', (code, signal) => {
    process.exitCode = typeof code === 'number' ? code : 1;
    if (signal) console.error(`Sequelize CLI terminó por ${signal}.`);
  });
}

if (require.main === module) main().catch((error) => fail(error.message));

module.exports = { operationArgs };
