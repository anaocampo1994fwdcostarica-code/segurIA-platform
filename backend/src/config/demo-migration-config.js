// Configuración de migraciones del entorno remoto de demostración (ADR 0020).
// Carga ESTRICTA de backend/.env.demo.migrations (nunca .env ni otros archivos), valida con zod,
// exige TLS verify-full con CA y verifica la identidad efectiva del migrador antes de migrar.
const path = require('node:path');
const { Client } = require('pg');
const { z } = require('zod');
const { loadEnvFilesStrict } = require('./env-files');
const { buildSslOptions, resolveCa } = require('./db-tls');
const { checkDistinctPasswords, checkRemotePassword } = require('./remote-password');
const {
  DEMO_DATABASE,
  DEMO_IDENTITY_SQL,
  DEMO_META_SCHEMA,
  checkDemoIdentity,
  checkEnvironmentTarget,
} = require('./environment-guard');

const backendDir = path.resolve(__dirname, '..', '..');
const DEMO_MIGRATIONS_FILE = '.env.demo.migrations';
// El migrador no debe recibir credenciales de la aplicación ni secretos de firma.
const FORBIDDEN_IN_MIGRATOR = ['DB_APP_USER', 'DB_APP_PASSWORD', 'JWT_ACCESS_SECRET', 'CSRF_SECRET'];

function loadDemoMigrationEnv(target = process.env, loader = loadEnvFilesStrict, readFile) {
  const loaded = loader(backendDir, [DEMO_MIGRATIONS_FILE], target);
  const rejected = [...loaded.missing, ...loaded.conflicts, ...loaded.unexpected];
  if (rejected.length > 0) throw new Error(`Configuración demo de migraciones rechazada: ${rejected.join(', ')}`);

  const shared = checkDistinctPasswords(target.DB_APP_PASSWORD, target.DB_MIGRATOR_PASSWORD);
  if (shared.length > 0) throw new Error(`Configuración demo insegura: ${shared[0]}`);
  const leaked = FORBIDDEN_IN_MIGRATOR.filter((name) => target[name] !== undefined);
  if (leaked.length > 0) throw new Error(`El migrador demo no debe recibir: ${leaked.join(', ')}`);

  const schema = z.object({
    NODE_ENV: z.literal('production'),
    APP_ENV: z.literal('demo'),
    SUPABASE_PROJECT_REF: z.string(),
    DB_HOST: z.string().min(1),
    // 5432: session pooler o conexión directa. 6543 (transaction pooler) no es apto para DDL.
    DB_PORT: z.coerce
      .number()
      .int()
      .refine((value) => value === 5432, 'DB_PORT debe ser 5432'),
    DB_NAME: z.literal(DEMO_DATABASE),
    DB_MIGRATOR_USER: z.string().min(1),
    DB_MIGRATOR_PASSWORD: z.string().min(1),
    DB_SSL_MODE: z.literal('verify-full'),
    DB_SSL_CA_FILE: z.string().optional(),
    DB_SSL_CA_PEM: z.string().optional(),
  });
  const result = schema.safeParse(target);
  if (!result.success) {
    throw new Error(
      `Configuración demo de migraciones inválida: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  }
  const data = result.data;
  const problems = checkEnvironmentTarget({
    nodeEnv: data.NODE_ENV,
    appEnv: data.APP_ENV,
    database: data.DB_NAME,
    user: data.DB_MIGRATOR_USER,
    role: 'migrator',
    host: data.DB_HOST,
    projectRef: data.SUPABASE_PROJECT_REF,
  });
  problems.push(...checkRemotePassword(data.DB_MIGRATOR_PASSWORD, 'DB_MIGRATOR_PASSWORD'));
  const ca = resolveCa({ file: data.DB_SSL_CA_FILE, pem: data.DB_SSL_CA_PEM, baseDir: backendDir }, readFile);
  problems.push(...ca.problems);
  if (problems.length > 0) throw new Error(`Configuración demo insegura: ${problems.join('; ')}`);
  return Object.freeze({ ...data, DB_SSL_CA: ca.ca });
}

/** Configuración de sequelize-cli para el entorno 'demo' (sin seeders). */
function buildDemoSequelizeConfig(config) {
  return {
    username: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    database: config.DB_NAME,
    host: config.DB_HOST,
    port: config.DB_PORT,
    dialect: 'postgres',
    logging: false,
    define: { underscored: true },
    pool: { max: 1, min: 0, idle: 10_000, acquire: 30_000 },
    dialectOptions: {
      application_name: 'seguria-demo-cli',
      connectionTimeoutMillis: 10_000,
      ssl: buildSslOptions({ mode: config.DB_SSL_MODE, ca: config.DB_SSL_CA, host: config.DB_HOST }),
    },
    // Los objetos se crean en 'seguria' por el search_path del rol migrador (setup-demo-supabase.sql).
    migrationStorageTableSchema: DEMO_META_SCHEMA,
    seederStorage: 'none',
  };
}

async function assertDemoMigrationIdentity(config, ClientClass = Client) {
  const client = new ClientClass({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    ssl: buildSslOptions({ mode: config.DB_SSL_MODE, ca: config.DB_SSL_CA, host: config.DB_HOST }),
    connectionTimeoutMillis: 10_000,
    application_name: 'seguria-demo-cli-guard',
  });
  try {
    await client.connect();
    const { rows } = await client.query(DEMO_IDENTITY_SQL);
    const problems = checkDemoIdentity(rows[0], 'migrator', config.SUPABASE_PROJECT_REF);
    if (problems.length > 0) throw new Error(`Identidad demo rechazada: ${problems.join('; ')}`);
  } finally {
    await client.end().catch(() => {});
  }
}

module.exports = {
  DEMO_MIGRATIONS_FILE,
  FORBIDDEN_IN_MIGRATOR,
  assertDemoMigrationIdentity,
  buildDemoSequelizeConfig,
  loadDemoMigrationEnv,
};
