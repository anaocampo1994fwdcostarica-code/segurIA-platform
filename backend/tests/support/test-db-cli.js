// Ejecuta sequelize-cli con la configuración de PRUEBAS en un proceso hijo.
// Las credenciales del migrador las carga ese proceso (src/config/database.test.js), nunca
// el proceso de Jest. Las barreras de identidad se aplican en cada invocación.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { RESERVED_PREFIXES } = require('../../src/config/env-files');

const backendDir = path.resolve(__dirname, '..', '..');
const cliPath = require.resolve('sequelize-cli/lib/sequelize');

/**
 * @param {string[]} args p. ej. ['db:migrate']
 * @param {{ env?: Record<string, string>, config?: string }} [options]
 *   env: variables EXTRA (para probar las barreras). config: archivo de configuración.
 */
function runTestDbCli(args, { env = {}, config = 'src/config/database.test.js' } = {}) {
  // Se parte del entorno del proceso SIN variables DB_* ni PG*: el hijo las toma de sus archivos.
  const childEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix))),
  );
  const configArgs = config === null ? [] : ['--config', config, '--env', 'test'];
  const result = spawnSync(process.execPath, [cliPath, ...args, ...configArgs], {
    cwd: backendDir,
    env: { ...childEnv, ...env },
    encoding: 'utf8',
    timeout: 60_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

/** Igual que runTestDbCli, pero lanza un error si el comando falla. */
function runTestDbCliOrThrow(args) {
  const result = runTestDbCli(args);
  if (result.status !== 0) {
    throw new Error(`sequelize-cli ${args.join(' ')} falló (código ${result.status}):\n${result.output}`);
  }
  return result;
}

module.exports = { runTestDbCli, runTestDbCliOrThrow, backendDir };
