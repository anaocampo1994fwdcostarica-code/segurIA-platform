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

const isTestName = (value) => typeof value === 'string' && value.startsWith('seguria_test');

/**
 * Comprueba la combinación configurada de entorno, base y usuario.
 * @param {{ nodeEnv?: string, database?: string, user?: string, role: 'app' | 'migrator' }} target
 * @returns {string[]} lista de problemas (vacía si la combinación es válida)
 */
function checkEnvironmentTarget({ nodeEnv, appEnv = 'development', database, user, role }) {
  const problems = [];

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

module.exports = {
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
