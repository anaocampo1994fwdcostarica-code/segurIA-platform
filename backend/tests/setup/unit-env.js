// Entorno SINTÉTICO de las pruebas unitarias (ADR 0016).
// - No carga ningún archivo .env (ni de desarrollo ni de pruebas).
// - Sobrescribe SIEMPRE las variables: una variable heredada de la terminal no puede
//   redirigir las pruebas unitarias a otra base.
// - DB_PORT=1 (puerto cerrado): si una prueba unitaria intentara usar PostgreSQL por
//   error, fallaría de inmediato en lugar de conectarse a una base real.
const { randomBytes } = require('node:crypto');

// Secretos de autenticación generados en cada ejecución: nunca se versionan valores.
const SYNTHETIC_ENV = {
  JWT_ACCESS_SECRET: randomBytes(32).toString('base64url'),
  CSRF_SECRET: randomBytes(32).toString('base64url'),
  POLICY_NUMBER_ENCRYPTION_KEY: randomBytes(32).toString('base64url'),
  POLICY_NUMBER_HMAC_KEY: randomBytes(32).toString('base64url'),
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '3001',
  DB_HOST: '127.0.0.1',
  DB_PORT: '1',
  DB_NAME: 'seguria_test',
  DB_APP_USER: 'seguria_test_app',
  DB_APP_PASSWORD: 'unit-test-synthetic-value',
  DB_POOL_MAX: '1',
};

// IA deshabilitada por defecto: cada suite de IA activa el modo simulado. Ninguna clave ni
// proveedor heredados pueden generar llamadas reales o costos.
delete process.env.DEEPSEEK_API_KEY;
delete process.env.LLM_PROVIDER;
delete process.env.AI_REAL_EXECUTION;
delete process.env.AI_SHARED_LEDGER_FILE;

for (const name of Object.keys(process.env)) {
  if (name.startsWith('DB_')) delete process.env[name];
}
Object.assign(process.env, SYNTHETIC_ENV);

// RF-26: ninguna prueba unitaria escribe evidencia de integraciones en PostgreSQL. La suite propia
// del servicio usa jest.requireActual.
jest.mock('../../src/modules/platform-administration/integration-log.service', () => ({
  ...jest.requireActual('../../src/modules/platform-administration/integration-log.service'),
  record: async () => {},
}));
require('./block-provider');
