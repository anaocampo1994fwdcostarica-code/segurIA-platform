// Entorno REAL de las pruebas de integración (ADR 0016).
// - Carga SOLO backend/.env.test (nunca .env, .env.migrations ni .env.test.migrations).
// - Aborta si una variable heredada contradice .env.test, o si hay variables DB_*/PG*
//   heredadas que .env.test no define (p. ej. DB_MIGRATOR_PASSWORD o PGPASSWORD).
//   Los mensajes muestran solo nombres, nunca valores.
const path = require('node:path');
const os = require('node:os');
const { loadEnvFilesStrict } = require('../../src/config/env-files');

const { missing, conflicts, unexpected } = loadEnvFilesStrict(path.resolve(__dirname, '..', '..'), ['.env.test']);
if (missing.length > 0) {
  throw new Error('Falta backend/.env.test (ver backend/.env.test.example y backend/README.md).');
}
// Claves sintéticas efímeras; no se cargan desde otros entornos ni se guardan en .env.test.
const { randomBytes } = require('node:crypto');
process.env.POLICY_NUMBER_ENCRYPTION_KEY = randomBytes(32).toString('base64url');
process.env.POLICY_NUMBER_HMAC_KEY = randomBytes(32).toString('base64url');
process.env.DOCUMENT_STORAGE_PATH = path.join(os.tmpdir(), 'seguria-synthetic-documents-test');
delete process.env.DEEPSEEK_API_KEY;
process.env.LLM_PROVIDER = 'simulated';
process.env.AI_RATE_LIMIT_PER_MINUTE = '100';
if (conflicts.length > 0 || unexpected.length > 0) {
  throw new Error(`Variables heredadas incompatibles con .env.test: ${[...conflicts, ...unexpected].join(', ')}`);
}
