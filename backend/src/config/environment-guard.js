// Barreras de entorno: impiden que un proceso use una base o un usuario de OTRO entorno
// (ADR 0014 y ADR 0016). Las usan el servidor (env.js) y las dos configuraciones de
// sequelize-cli (database.js y database.test.js).
// Solo devuelve NOMBRES de variables y descripciones: nunca valores sensibles.

const TEST_DATABASE = 'seguria_test';
const TEST_MARKER = 'seguria:test';
const TEST_USERS = Object.freeze({ app: 'seguria_test_app', migrator: 'seguria_test_migrator' });
const DEVELOPMENT_DATABASE = 'seguria_dev';
const MANUAL_DATABASE = 'seguria_manual';
const MANUAL_MARKER = 'seguria:manual';
const MANUAL_USERS = Object.freeze({ app: 'seguria_manual_app', migrator: 'seguria_manual_migrator' });

// Entorno remoto de demostración (ADR 0020): Supabase, base 'postgres', esquema propio 'seguria'.
const DEMO_DATABASE = 'postgres';
const DEMO_SCHEMA = 'seguria';
const DEMO_META_SCHEMA = 'seguria_meta';
const DEMO_MARKER_PREFIX = 'seguria:demo';
const DEMO_USERS = Object.freeze({ app: 'seguria_demo_app', migrator: 'seguria_demo_migrator' });
const SUPABASE_PROJECT_REF_PATTERN = /^[a-z]{20}$/;
// Session pooler (Supavisor, IPv4): aws-<n>-<región>.pooler.supabase.com, usuario <rol>.<ref>.
const SUPABASE_POOLER_HOST = /^aws-\d+-[a-z]{2}-[a-z]+-\d+\.pooler\.supabase\.com$/;
// Conexión directa (solo IPv6 en el plan Free): db.<ref>.supabase.co, usuario <rol>.
const SUPABASE_DIRECT_HOST = /^db\.([a-z]{20})\.supabase\.co$/;
const LOOPBACK_HOSTS = Object.freeze(['127.0.0.1', 'localhost', '::1']);

const isLoopbackHost = (host) => typeof host === 'string' && LOOPBACK_HOSTS.includes(host.toLowerCase());
const isSupabaseHost = (host) => typeof host === 'string' && /(^|\.)supabase\.(co|com)\.?$/i.test(host);
const demoMarker = (projectRef) => `${DEMO_MARKER_PREFIX}:${projectRef}`;

/**
 * Comprueba host, usuario, base y proyecto configurados para APP_ENV=demo.
 * El hostname solo no identifica el proyecto: se exige además coherencia con el usuario
 * y, después, el marcador leído desde la base (checkDemoIdentity).
 * @param {{ nodeEnv?: string, database?: string, host?: string, user?: string, role: 'app' | 'migrator', projectRef?: string }} target
 * @returns {string[]}
 */
function checkDemoTarget({ nodeEnv, database, host, user, role, projectRef }) {
  const problems = [];
  if (nodeEnv !== 'production') problems.push('APP_ENV=demo requiere NODE_ENV=production');
  if (database !== DEMO_DATABASE) problems.push(`APP_ENV=demo requiere DB_NAME=${DEMO_DATABASE}`);
  if (!SUPABASE_PROJECT_REF_PATTERN.test(projectRef ?? '')) {
    problems.push('SUPABASE_PROJECT_REF debe tener 20 letras minúsculas');
    return problems;
  }
  const expectedUser = DEMO_USERS[role];
  const normalizedHost = typeof host === 'string' ? host.toLowerCase() : '';
  const direct = SUPABASE_DIRECT_HOST.exec(normalizedHost);
  if (SUPABASE_POOLER_HOST.test(normalizedHost)) {
    if (user !== `${expectedUser}.${projectRef}`) {
      problems.push(`con el session pooler, el usuario debe ser ${expectedUser}.<SUPABASE_PROJECT_REF>`);
    }
  } else if (direct) {
    if (direct[1] !== projectRef) problems.push('DB_HOST no corresponde a SUPABASE_PROJECT_REF');
    if (user !== expectedUser) problems.push(`con la conexión directa, el usuario debe ser ${expectedUser}`);
  } else {
    problems.push('DB_HOST debe ser el session pooler o db.<ref>.supabase.co de Supabase');
  }
  return problems;
}

/**
 * Identidad EFECTIVA de una conexión demo (rol, base, esquema y marcador con el ref).
 * @param {{ database: string, currentUser: string, sessionUser: string, marker: string | null, currentSchema?: string }} identity
 * @param {'app' | 'migrator'} role
 * @param {string} projectRef
 */
function checkDemoIdentity(identity, role, projectRef) {
  const { database, currentUser, sessionUser, marker, currentSchema } = identity ?? {};
  const problems = [];
  if (database !== DEMO_DATABASE) problems.push('current_database() no es la base demo');
  if (currentUser !== DEMO_USERS[role]) problems.push('current_user no es el usuario demo esperado');
  if (sessionUser !== DEMO_USERS[role]) problems.push('session_user no es el usuario demo esperado');
  if (currentSchema !== DEMO_SCHEMA)
    problems.push(`current_schema() no es ${DEMO_SCHEMA} (revise search_path del rol)`);
  if (!SUPABASE_PROJECT_REF_PATTERN.test(projectRef ?? '') || marker !== demoMarker(projectRef)) {
    problems.push('el esquema seguria no tiene el marcador del proyecto demo esperado');
  }
  return problems;
}

/**
 * Configuraciones genéricas de sequelize-cli (database.js) y seeders: solo locales.
 * @param {{ appEnv?: string, host?: string }} target
 * @returns {string[]}
 */
function checkLocalCliTarget({ appEnv, host }) {
  const problems = [];
  if (appEnv === 'demo') problems.push('APP_ENV=demo no está permitido aquí: use npm run db:demo:*');
  if (!isLoopbackHost(host)) problems.push('DB_HOST debe ser loopback (127.0.0.1, localhost o ::1)');
  return problems;
}

function hostProblems(host) {
  if (host === undefined || isLoopbackHost(host)) return [];
  if (isSupabaseHost(host)) return ['los hosts de Supabase solo se permiten con APP_ENV=demo'];
  return ['fuera de APP_ENV=demo, DB_HOST debe ser loopback'];
}

const isTestName = (value) => typeof value === 'string' && value.startsWith('seguria_test');

/**
 * Comprueba la combinación configurada de entorno, base y usuario.
 * @param {{ nodeEnv?: string, database?: string, user?: string, role: 'app' | 'migrator' }} target
 * @returns {string[]} lista de problemas (vacía si la combinación es válida)
 */
function checkEnvironmentTarget({ nodeEnv, appEnv = 'development', database, user, role, host, projectRef }) {
  if (appEnv === 'demo') return checkDemoTarget({ nodeEnv, database, host, user, role, projectRef });
  // host es opcional (compatibilidad); si se indica, fuera de demo debe ser loopback.
  const problems = hostProblems(host);

  if (appEnv === 'manual') {
    if (nodeEnv !== 'development') problems.push('APP_ENV=manual requiere NODE_ENV=development');
    if (database !== MANUAL_DATABASE) problems.push(`APP_ENV=manual requiere DB_NAME=${MANUAL_DATABASE}`);
    if (user !== MANUAL_USERS[role]) problems.push(`APP_ENV=manual requiere el usuario ${MANUAL_USERS[role]}`);
    return problems;
  }

  if (nodeEnv === 'test') {
    if (database !== TEST_DATABASE) problems.push(`con NODE_ENV=test, DB_NAME debe ser ${TEST_DATABASE}`);
    if (user !== TEST_USERS[role]) problems.push(`con NODE_ENV=test, el usuario debe ser ${TEST_USERS[role]}`);
    return problems;
  }

  // Fuera de test: nunca la base ni los usuarios de pruebas.
  if (isTestName(database)) problems.push(`la base ${TEST_DATABASE} solo se permite con NODE_ENV=test`);
  if (isTestName(user)) problems.push('los usuarios de pruebas solo se permiten con NODE_ENV=test');

  // En producción, nunca la base de desarrollo.
  if (nodeEnv === 'production' && database === DEVELOPMENT_DATABASE) {
    problems.push(`la base ${DEVELOPMENT_DATABASE} no se permite con NODE_ENV=production`);
  }
  return problems;
}

/**
 * Comprueba la identidad EFECTIVA de una conexión ya abierta (no la configurada).
 * @param {{ database: string, currentUser: string, sessionUser: string, marker: string | null }} identity
 * @param {'app' | 'migrator'} role
 * @returns {string[]}
 */
function checkTestIdentity({ database, currentUser, sessionUser, marker }, role) {
  const problems = [];
  if (database !== TEST_DATABASE) problems.push('current_database() no es la base de pruebas');
  if (currentUser !== TEST_USERS[role]) problems.push('current_user no es el usuario de pruebas esperado');
  if (sessionUser !== TEST_USERS[role]) problems.push('session_user no es el usuario de pruebas esperado');
  if (marker !== TEST_MARKER) problems.push('la base no tiene el marcador de pruebas');
  return problems;
}

function checkManualIdentity({ database, currentUser, sessionUser, marker }, role) {
  const problems = [];
  if (database !== MANUAL_DATABASE) problems.push('current_database() no es la base manual');
  if (currentUser !== MANUAL_USERS[role]) problems.push('current_user no es el usuario manual esperado');
  if (sessionUser !== MANUAL_USERS[role]) problems.push('session_user no es el usuario manual esperado');
  if (marker !== MANUAL_MARKER) problems.push('la base no tiene el marcador manual');
  return problems;
}

// Consulta que obtiene la identidad efectiva de la conexión.
const IDENTITY_SQL = `SELECT current_database() AS database,
       current_user AS "currentUser",
       session_user AS "sessionUser",
       shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS marker`;

// Identidad demo. En Supabase la base es 'postgres' y no se usa COMMENT ON DATABASE: el marcador
// vive en COMMENT ON SCHEMA seguria (pg_description es legible por cualquier rol y no requiere
// acceso a seguria_meta). current_schema() confirma que search_path del rol apunta a seguria.
const DEMO_IDENTITY_SQL = `SELECT current_database() AS database,
       current_user AS "currentUser",
       session_user AS "sessionUser",
       current_schema() AS "currentSchema",
       obj_description(to_regnamespace('${DEMO_SCHEMA}')::oid, 'pg_namespace') AS marker`;

/** Verifica la identidad demo con una instancia de Sequelize ya configurada (arranque). */
async function assertDemoRuntimeIdentity(sequelize, projectRef) {
  const [rows] = await sequelize.query(DEMO_IDENTITY_SQL);
  const problems = checkDemoIdentity(rows[0], 'app', projectRef);
  if (problems.length > 0) throw new Error(`Identidad de base demo rechazada: ${problems.join('; ')}`);
}

module.exports = {
  DEMO_DATABASE,
  DEMO_IDENTITY_SQL,
  DEMO_META_SCHEMA,
  DEMO_SCHEMA,
  DEMO_USERS,
  LOOPBACK_HOSTS,
  SUPABASE_PROJECT_REF_PATTERN,
  assertDemoRuntimeIdentity,
  checkDemoIdentity,
  checkDemoTarget,
  checkLocalCliTarget,
  demoMarker,
  isLoopbackHost,
  isSupabaseHost,
  TEST_DATABASE,
  TEST_MARKER,
  TEST_USERS,
  DEVELOPMENT_DATABASE,
  MANUAL_DATABASE,
  MANUAL_MARKER,
  MANUAL_USERS,
  IDENTITY_SQL,
  checkEnvironmentTarget,
  checkManualIdentity,
  checkTestIdentity,
};
