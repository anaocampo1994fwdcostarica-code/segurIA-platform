// Arranque explícito del entorno manual. No usa .env ni hereda variables DB_/PG.
const path = require('node:path');
const { loadEnvFilesStrict } = require('./env-files');
const { authorizeManualWrapper } = require('./manual-runtime-context');

const backendDir = path.resolve(__dirname, '..', '..');
const result = loadEnvFilesStrict(backendDir, ['.env.manual']);
if (result.missing.length || result.conflicts.length || result.unexpected.length) {
  const problems = [...result.missing, ...result.conflicts, ...result.unexpected];
  console.error(`Configuración manual rechazada: ${problems.join(', ')}`);
  process.exit(1);
}
if (process.env.APP_ENV !== 'manual') {
  console.error('Configuración manual rechazada: APP_ENV debe ser manual.');
  process.exit(1);
}
authorizeManualWrapper();
require('../index');
