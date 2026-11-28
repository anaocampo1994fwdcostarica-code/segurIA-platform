// Entorno REAL de las pruebas de integración (ADR 0016).
// - Carga SOLO backend/.env.test (nunca .env, .env.migrations ni .env.test.migrations).
// - Aborta si una variable heredada contradice .env.test, o si hay variables DB_*/PG*
//   heredadas que .env.test no define (p. ej. DB_MIGRATOR_PASSWORD o PGPASSWORD).
//   Los mensajes muestran solo nombres, nunca valores.
const path = require('node:path');
const { loadEnvFilesStrict } = require('../../src/config/env-files');

const { missing, conflicts, unexpected } = loadEnvFilesStrict(path.resolve(__dirname, '..', '..'), ['.env.test']);
if (missing.length > 0) {
  throw new Error('Falta backend/.env.test (ver backend/.env.test.example y backend/README.md).');
}
if (conflicts.length > 0 || unexpected.length > 0) {
  throw new Error(`Variables heredadas incompatibles con .env.test: ${[...conflicts, ...unexpected].join(', ')}`);
}
