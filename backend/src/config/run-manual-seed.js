const { spawn } = require('node:child_process');
const path = require('node:path');
const { Client } = require('pg');
const { Sequelize } = require('sequelize');
const {
  assertManualMigrationIdentity,
  assertManualTransactionIdentity,
  loadManualMigrationEnv,
} = require('./manual-migration-config');
const seeder = require('../database/seeders-manual/manual-legal-documents');

const MANUAL_SEEDERS_PATH = path.resolve(__dirname, '..', 'database', 'seeders-manual');
const SEED_FILE = '20261203000001-manual-legal-documents.js';
const WRAPPER_ADVISORY_LOCK_KEY = 2026120302;
const OPERATIONS = Object.freeze({
  seed: ['db:seed', '--seed', SEED_FILE],
  undo: ['db:seed:undo', '--seed', SEED_FILE],
});

function operationArgs(args) {
  if (args.length !== 1 || !Object.hasOwn(OPERATIONS, args[0])) return null;
  return [
    ...OPERATIONS[args[0]],
    '--seeders-path',
    MANUAL_SEEDERS_PATH,
    '--config',
    path.resolve(__dirname, 'database.manual.js'),
    '--env',
    'manual',
  ];
}

async function withManualAdvisoryLock(config, callback) {
  const client = new Client({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    connectionTimeoutMillis: 5_000,
    application_name: 'seguria-manual-seeder-wrapper',
  });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [WRAPPER_ADVISORY_LOCK_KEY]);
    return await callback(client);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [WRAPPER_ADVISORY_LOCK_KEY]).catch(() => {});
    await client.end().catch(() => {});
  }
}

async function isSeederRecorded(client) {
  const result = await client.query('SELECT 1 FROM "seguria_meta"."SequelizeData" WHERE name = $1 LIMIT 1', [
    SEED_FILE,
  ]);
  return result.rows.length > 0;
}

async function validateRegisteredSeeder(config) {
  const sequelize = new Sequelize({
    username: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    database: config.DB_NAME,
    host: config.DB_HOST,
    port: config.DB_PORT,
    dialect: 'postgres',
    logging: false,
  });
  try {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('SELECT pg_advisory_xact_lock(:lockKey)', {
        replacements: { lockKey: seeder.ADVISORY_LOCK_KEY },
        transaction,
      });
      await assertManualTransactionIdentity(config, sequelize, transaction);
      await seeder.validateExistingSet(sequelize.getQueryInterface(), transaction);
    });
  } finally {
    await sequelize.close();
  }
  console.log('Los documentos legales sintéticos ya existen y fueron validados; no se realizaron cambios.');
}

async function inspectUndoWithoutTracking(config) {
  const sequelize = new Sequelize({
    username: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    database: config.DB_NAME,
    host: config.DB_HOST,
    port: config.DB_PORT,
    dialect: 'postgres',
    logging: false,
  });
  try {
    return await sequelize.transaction(async (transaction) => {
      await sequelize.query('SELECT pg_advisory_xact_lock(:lockKey)', {
        replacements: { lockKey: seeder.ADVISORY_LOCK_KEY },
        transaction,
      });
      await assertManualTransactionIdentity(config, sequelize, transaction);
      const existing = await seeder.findExisting(sequelize.getQueryInterface(), transaction);
      if (existing.documents.length === 0 && existing.versions.length === 0) return 'empty';
      seeder.assertCompleteSet(existing);
      return 'complete';
    });
  } finally {
    await sequelize.close();
  }
}

function runCli(fixedArgs) {
  return new Promise((resolve, reject) => {
    const cli = require.resolve('sequelize-cli/lib/sequelize');
    const child = spawn(process.execPath, [cli, ...fixedArgs], {
      cwd: path.resolve(__dirname, '..', '..'),
      env: process.env,
      shell: false,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) return reject(new Error(`Sequelize CLI terminó por ${signal}.`));
      resolve(typeof code === 'number' ? code : 1);
    });
  });
}

async function main() {
  const fixedArgs = operationArgs(process.argv.slice(2));
  if (!fixedArgs) {
    console.error('Uso: node src/config/run-manual-seed.js <seed|undo>');
    process.exitCode = 1;
    return;
  }

  let config;
  try {
    config = loadManualMigrationEnv();
    await assertManualMigrationIdentity(config);
    process.exitCode = await withManualAdvisoryLock(config, async (client) => {
      const recorded = await isSeederRecorded(client);
      if (process.argv[2] === 'seed' && recorded) {
        await validateRegisteredSeeder(config);
        return 0;
      }
      if (process.argv[2] === 'undo' && !recorded) {
        const state = await inspectUndoWithoutTracking(config);
        if (state === 'empty') {
          console.log('No hay documentos legales sintéticos ni seguimiento que revertir.');
          return 0;
        }
        throw new Error('No se revierte: existen documentos sintéticos sin seguimiento en SequelizeData.');
      }
      return runCli(fixedArgs);
    });
  } catch (error) {
    console.error(`Seeder manual rechazado: ${error.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

module.exports = {
  MANUAL_SEEDERS_PATH,
  WRAPPER_ADVISORY_LOCK_KEY,
  isSeederRecorded,
  operationArgs,
  SEED_FILE,
  withManualAdvisoryLock,
};
