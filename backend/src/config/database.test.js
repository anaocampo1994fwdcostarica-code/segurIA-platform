// Configuración de sequelize-cli EXCLUSIVA de pruebas (ADR 0016).
// Uso: npm run db:test:migrate | db:test:migrate:undo | db:test:seed | db:test:seed:undo
// (o sequelize-cli --config src/config/database.test.js --env test ...).
//
// Barreras, aplicadas ANTES de que sequelize-cli ejecute cualquier operación:
//   1. Carga SOLO .env.test y .env.test.migrations (nunca .env ni .env.migrations) y
//      aborta si una variable heredada contradice esos archivos.
//   2. Exige NODE_ENV=test, DB_NAME=seguria_test y DB_MIGRATOR_USER=seguria_test_migrator.
//   3. Abre una conexión con ESAS credenciales y verifica la identidad efectiva:
//      current_database(), current_user, session_user y el marcador 'seguria:test'.
//      Es la misma identidad que usará sequelize-cli para migrar o sembrar.
// Los mensajes muestran solo nombres de variables, nunca sus valores.
const path = require('node:path');
const { z } = require('zod');
const { Client } = require('pg');
const { loadEnvFilesStrict } = require('./env-files');
const { checkEnvironmentTarget, checkLocalCliTarget, checkTestIdentity, IDENTITY_SQL } = require('./environment-guard');

const backendDir = path.resolve(__dirname, '..', '..');

function abort(title, problems) {
  console.error(`${title}:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}

const schema = z.object({
  NODE_ENV: z.literal('test'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_NAME: z.string().min(1),
  DB_MIGRATOR_USER: z.string().min(1),
  DB_MIGRATOR_PASSWORD: z.string().min(1),
});

async function buildTestConfig() {
  // 1. Archivos de pruebas, sin variables heredadas contradictorias.
  const { conflicts, unexpected, missing } = loadEnvFilesStrict(backendDir, ['.env.test', '.env.test.migrations']);
  if (missing.length > 0) abort('Faltan archivos de entorno de pruebas', missing);
  if (conflicts.length > 0 || unexpected.length > 0) {
    abort(
      'Variables heredadas contradicen la configuración de pruebas',
      [...conflicts, ...unexpected].map((name) => `${name} (elimínela de la terminal)`),
    );
  }

  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    abort(
      'Configuración de migraciones de pruebas inválida',
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    );
  }
  const env = parsed.data;

  // 2. Combinación configurada.
  // ADR 0020: las pruebas solo admiten un host loopback.
  const targetProblems = [
    ...checkLocalCliTarget({ appEnv: process.env.APP_ENV, host: env.DB_HOST }),
    ...checkEnvironmentTarget({
      nodeEnv: env.NODE_ENV,
      database: env.DB_NAME,
      user: env.DB_MIGRATOR_USER,
      role: 'migrator',
    }),
  ];
  if (targetProblems.length > 0) abort('Configuración de migraciones de pruebas insegura', targetProblems);

  // 3. Identidad efectiva de la conexión que usará sequelize-cli.
  const client = new Client({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_MIGRATOR_USER,
    password: env.DB_MIGRATOR_PASSWORD,
    connectionTimeoutMillis: 5_000,
    application_name: 'seguria-test-cli-guard',
  });
  let identity;
  try {
    await client.connect();
    ({
      rows: [identity],
    } = await client.query(IDENTITY_SQL));
  } catch (err) {
    abort('No se pudo verificar la base de pruebas', [`código ${err.code ?? 'desconocido'}`]);
  } finally {
    await client.end().catch(() => {});
  }
  const identityProblems = checkTestIdentity(identity, 'migrator');
  if (identityProblems.length > 0) abort('La conexión NO corresponde a la base de pruebas', identityProblems);

  const config = {
    username: env.DB_MIGRATOR_USER,
    password: env.DB_MIGRATOR_PASSWORD,
    database: env.DB_NAME,
    host: env.DB_HOST,
    port: env.DB_PORT,
    dialect: 'postgres',
    logging: false,
    define: { underscored: true },
    dialectOptions: { application_name: 'seguria-test-cli' },
    migrationStorageTableSchema: 'seguria_meta',
    seederStorage: 'sequelize',
    seederStorageTableSchema: 'seguria_meta',
  };
  return { test: config };
}

module.exports = buildTestConfig;
