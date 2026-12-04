// Genera un SQL temporal con los VERIFICADORES SCRAM (no las contraseñas) de los dos roles demo, leyendo las
// contraseñas de .env.demo y .env.demo.migrations. No imprime secretos ni verificadores.
// Uso: node generar-sql-contrasenas.js --backend <carpeta backend> --out <archivo .sql nuevo>
// El archivo se crea con `wx` (falla si existe) y modo 0600; el llamador (PowerShell) restringe además la
// carpeta y lo elimina en `finally`.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { PASSWORD_PATTERN, VERIFIER_PATTERN, scramSha256Verifier } = require('./scram');

const APP_ROLE = 'seguria_demo_app';
const MIGRATOR_ROLE = 'seguria_demo_migrator';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1];
  }
  return args;
}

function readPassword(backend, file, key) {
  let value;
  try {
    value = parseEnv(fs.readFileSync(path.join(backend, file), 'utf8'))[key];
  } catch {
    throw new Error(`No se pudo leer ${file}.`);
  }
  if (!PASSWORD_PATTERN.test(value ?? '')) throw new Error(`${key}: formato inesperado (32-128 caracteres Base64URL).`);
  return value;
}

/** @returns {string} SQL con BEGIN / ALTER ROLE ×2 / COMMIT; los verificadores se validan antes de interpolar. */
function buildRolePasswordSql(appPassword, migratorPassword, verifier = scramSha256Verifier) {
  if (appPassword === migratorPassword) throw new Error('Las contraseñas de app y migrador deben ser distintas.');
  const appVerifier = verifier(appPassword);
  const migratorVerifier = verifier(migratorPassword);
  for (const v of [appVerifier, migratorVerifier]) {
    if (!VERIFIER_PATTERN.test(v)) throw new Error('Verificador con formato inesperado.');
  }
  return [
    '\\set ON_ERROR_STOP on',
    'BEGIN;',
    `ALTER ROLE ${APP_ROLE} PASSWORD '${appVerifier}';`,
    `ALTER ROLE ${MIGRATOR_ROLE} PASSWORD '${migratorVerifier}';`,
    'COMMIT;',
    '',
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.backend || !args.out) throw new Error('Uso: --backend <carpeta> --out <archivo.sql>');
  const sql = buildRolePasswordSql(
    readPassword(args.backend, '.env.demo', 'DB_APP_PASSWORD'),
    readPassword(args.backend, '.env.demo.migrations', 'DB_MIGRATOR_PASSWORD'),
  );
  fs.writeFileSync(args.out, sql, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  console.log('SQL de verificadores generado (no mostrado).');
}

/* istanbul ignore next -- punto de entrada del proceso */
if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { APP_ROLE, MIGRATOR_ROLE, buildRolePasswordSql, main, parseArgs, readPassword };
