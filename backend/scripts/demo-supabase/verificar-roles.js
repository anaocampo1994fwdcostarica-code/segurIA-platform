// Comprobación de SOLO LECTURA de la conexión de ambos roles demo (TLS verify-full). No imprime secretos.
// Reintento acotado ante un posible retraso de autenticación del pooler (hipótesis, no causa confirmada):
// como máximo MAX_ATTEMPTS intentos por rol, separados por --delay-ms (por defecto 20 s).
// Uso: node verificar-roles.js --backend <carpeta backend> [--attempts 5] [--delay-ms 20000]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { parseArgs } = require('./generar-sql-contrasenas');

const MAX_ATTEMPTS = 5;
const DEFAULT_DELAY_MS = 20_000;

const PRIVILEGES_SQL = `SELECT
  has_schema_privilege(current_user,'seguria','USAGE') usage_seguria,
  has_schema_privilege(current_user,'seguria','CREATE') create_seguria,
  has_schema_privilege(current_user,'public','CREATE') create_public,
  has_schema_privilege(current_user,'seguria_meta','USAGE') usage_meta,
  has_schema_privilege(current_user,'seguria_meta','CREATE') create_meta,
  has_database_privilege(current_user,current_database(),'CREATE') create_database,
  has_schema_privilege('anon','seguria','USAGE') anon_usage,
  has_schema_privilege('authenticated','seguria','USAGE') auth_usage`;

function loadEnv(backend, file) {
  try {
    return parseEnv(fs.readFileSync(path.join(backend, file), 'utf8'));
  } catch {
    throw new Error(`No se pudo leer ${file}.`);
  }
}

/** Solo devuelve códigos/mensajes breves: nunca la configuración (que contiene la contraseña). */
function safeError(error) {
  return String(error?.code || error?.message || 'error').slice(0, 120);
}

async function checkOnce(Client, env, userKey, passKey, expectedRole) {
  const client = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    database: env.DB_NAME,
    user: env[userKey],
    password: env[passKey],
    ssl: { ca: fs.readFileSync(env.DB_SSL_CA_FILE, 'utf8'), rejectUnauthorized: true, servername: env.DB_HOST },
    connectionTimeoutMillis: 15_000,
  });
  const out = {};
  try {
    await client.connect();
    const q = async (sql) => (await client.query(sql)).rows;
    const id = (
      await q(`SELECT current_database() db, current_user cu, session_user su, current_schema() sch,
        current_setting('search_path') sp, obj_description('seguria'::regnamespace,'pg_namespace') marcador`)
    )[0];
    out.identidad = {
      db: id.db,
      current_user: id.cu,
      session_user: id.su,
      current_schema: id.sch,
      search_path: id.sp,
      marcador_ok: id.marcador === `seguria:demo:${env.SUPABASE_PROJECT_REF}`,
    };
    out.usuario_esperado = id.cu === expectedRole;
    out.atributos = (
      await q(`SELECT rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolinherit, rolconnlimit
        FROM pg_roles WHERE rolname = current_user`)
    )[0];
    out.privilegios = (await q(PRIVILEGES_SQL))[0];
    out.ssl = (await q('SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()'))[0]?.ssl === true;
    out.ok = true;
  } catch (error) {
    out.ok = false;
    out.error = safeError(error);
  } finally {
    await client.end().catch(() => {});
  }
  return out;
}

async function checkWithRetry(deps, label, env, userKey, passKey, expectedRole, { attempts, delayMs }) {
  let result;
  for (let n = 1; n <= attempts; n += 1) {
    result = { rol: label, intento: n, ...(await checkOnce(deps.Client, env, userKey, passKey, expectedRole)) };
    if (result.ok || n === attempts) break;
    await deps.sleep(delayMs);
  }
  return result;
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const args = parseArgs(argv);
  if (!args.backend) throw new Error('Uso: --backend <carpeta backend>');
  const attempts = Math.min(Math.max(Number(args.attempts ?? MAX_ATTEMPTS), 1), MAX_ATTEMPTS);
  const delayMs = Math.max(Number(args['delay-ms'] ?? DEFAULT_DELAY_MS), 0);
  const Client = deps.Client ?? require(path.join(args.backend, 'node_modules', 'pg')).Client;
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const migrator = loadEnv(args.backend, '.env.demo.migrations');
  const app = loadEnv(args.backend, '.env.demo');
  const opts = { attempts, delayMs };
  const results = [
    await checkWithRetry(
      { Client, sleep },
      'migrator',
      migrator,
      'DB_MIGRATOR_USER',
      'DB_MIGRATOR_PASSWORD',
      'seguria_demo_migrator',
      opts,
    ),
    await checkWithRetry({ Client, sleep }, 'app', app, 'DB_APP_USER', 'DB_APP_PASSWORD', 'seguria_demo_app', opts),
  ];
  console.log(JSON.stringify(results, null, 1));
  return results.every((r) => r.ok);
}

/* istanbul ignore next -- punto de entrada del proceso */
if (require.main === module) {
  main()
    .then((ok) => {
      process.exitCode = ok ? 0 : 1;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { MAX_ATTEMPTS, checkWithRetry, main, safeError };
