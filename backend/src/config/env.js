// Lee y valida las variables de entorno de la aplicación al arrancar.
// Si alguna falta o es inválida, el servidor NO inicia (doc FWD 01 §6).
// Las credenciales de migraciones NO se validan aquí: la aplicación no las necesita.
const { z } = require('zod');
const { checkEnvironmentTarget } = require('./environment-guard');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Fase local: solo direcciones de loopback. Abrir a la red será un cambio explícito.
  HOST: z.enum(['127.0.0.1', 'localhost', '::1']).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  // PostgreSQL: usuario de la aplicación (solo SELECT, INSERT, UPDATE, DELETE).
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_NAME: z.string().min(1),
  DB_APP_USER: z.string().min(1),
  DB_APP_PASSWORD: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
});

// Defensa: el servidor nunca debe recibir las credenciales del migrador (ADR 0005).
// Viven en .env.migrations y solo las carga sequelize-cli.
const FORBIDDEN_IN_SERVER = ['DB_MIGRATOR_USER', 'DB_MIGRATOR_PASSWORD'];
const leaked = FORBIDDEN_IN_SERVER.filter((name) => process.env[name] !== undefined);
if (leaked.length > 0) {
  console.error(
    `Configuración insegura: el servidor recibió credenciales del migrador (${leaked.join(', ')}).\n` +
      'Muévalas de .env a .env.migrations.',
  );
  process.exit(1);
}

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Solo se muestran los nombres de las variables con problemas, nunca sus valores.
  const problems = result.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`).join('\n');
  console.error(`Configuración de entorno inválida:\n${problems}`);
  process.exit(1);
}

// Barrera de entorno (ADR 0016): test solo con seguria_test y su usuario; fuera de test,
// nunca la base ni los usuarios de pruebas; en producción, nunca la base de desarrollo.
const targetProblems = checkEnvironmentTarget({
  nodeEnv: result.data.NODE_ENV,
  database: result.data.DB_NAME,
  user: result.data.DB_APP_USER,
  role: 'app',
});
if (targetProblems.length > 0) {
  console.error(`Configuración de entorno insegura:\n${targetProblems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}

module.exports = Object.freeze(result.data);
