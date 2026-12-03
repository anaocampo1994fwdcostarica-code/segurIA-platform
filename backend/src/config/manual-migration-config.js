const path = require('node:path');
const { Client } = require('pg');
const { z } = require('zod');
const { loadEnvFilesStrict } = require('./env-files');
const { checkEnvironmentTarget, checkManualIdentity, IDENTITY_SQL } = require('./environment-guard');

const backendDir = path.resolve(__dirname, '..', '..');

function loadManualMigrationEnv(target = process.env, loader = loadEnvFilesStrict) {
  const loaded = loader(backendDir, ['.env.manual.migrations'], target);
  const problems = [...loaded.missing, ...loaded.conflicts, ...loaded.unexpected];
  if (problems.length > 0) {
    throw new Error(`Configuración manual de migraciones rechazada: ${problems.join(', ')}`);
  }

  const schema = z.object({
    NODE_ENV: z.literal('development'),
    APP_ENV: z.literal('manual'),
    DB_HOST: z.literal('127.0.0.1'),
    DB_PORT: z.coerce
      .number()
      .int()
      .refine((value) => value === 5432, 'DB_PORT debe ser 5432'),
    DB_NAME: z.literal('seguria_manual'),
    DB_MIGRATOR_USER: z.literal('seguria_manual_migrator'),
    DB_MIGRATOR_PASSWORD: z.string().min(1),
  });
  const result = schema.safeParse(target);
  if (!result.success) {
    throw new Error(
      `Configuración manual de migraciones inválida: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  }
  const targetProblems = checkEnvironmentTarget({
    nodeEnv: result.data.NODE_ENV,
    appEnv: result.data.APP_ENV,
    database: result.data.DB_NAME,
    user: result.data.DB_MIGRATOR_USER,
    role: 'migrator',
  });
  if (targetProblems.length > 0) throw new Error(`Configuración manual insegura: ${targetProblems.join('; ')}`);
  return Object.freeze(result.data);
}

async function assertManualMigrationIdentity(config, ClientClass = Client) {
  const client = new ClientClass({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    connectionTimeoutMillis: 5_000,
    application_name: 'seguria-manual-cli-guard',
  });
  try {
    await client.connect();
    const { rows } = await client.query(IDENTITY_SQL);
    const problems = checkManualIdentity(rows[0], 'migrator');
    if (problems.length > 0) throw new Error(`Identidad manual rechazada: ${problems.join('; ')}`);
  } finally {
    await client.end().catch(() => {});
  }
}

async function assertManualTransactionIdentity(config, sequelize, transaction) {
  const [rows] = await sequelize.query(IDENTITY_SQL, { transaction });
  const problems = checkManualIdentity(rows[0], 'migrator');
  if (problems.length > 0) throw new Error(`Identidad manual rechazada: ${problems.join('; ')}`);
  if (config.APP_ENV !== 'manual' || config.NODE_ENV !== 'development') {
    throw new Error('Configuración manual rechazada dentro de la transacción.');
  }
}

module.exports = { assertManualMigrationIdentity, assertManualTransactionIdentity, loadManualMigrationEnv };
