// Configuración que usa SOLO sequelize-cli (migraciones y seeders).
// Se conecta con el usuario de migraciones (seguria_migrator), nunca con el de la aplicación.
// La aplicación en ejecución usa src/database/connection.js con seguria_app.
const fs = require('node:fs');
const path = require('node:path');
const { z } = require('zod');

// sequelize-cli no recibe --env-file: los archivos se cargan de forma nativa (sin dotenv), si existen.
//   .env             → conexión común (DB_HOST, DB_PORT, DB_NAME)
//   .env.migrations  → credenciales del migrador (el servidor NUNCA carga este archivo)
const backendDir = path.resolve(__dirname, '..', '..');
for (const file of ['.env', '.env.migrations']) {
  const filePath = path.join(backendDir, file);
  if (fs.existsSync(filePath)) process.loadEnvFile(filePath);
}

const migratorSchema = z.object({
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_NAME: z.string().min(1),
  DB_MIGRATOR_USER: z.string().min(1),
  DB_MIGRATOR_PASSWORD: z.string().min(1),
});

const result = migratorSchema.safeParse(process.env);
if (!result.success) {
  const problems = result.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`Configuración de migraciones inválida:\n${problems}`);
  process.exit(1);
}
const env = result.data;

const config = {
  username: env.DB_MIGRATOR_USER,
  password: env.DB_MIGRATOR_PASSWORD,
  database: env.DB_NAME,
  host: env.DB_HOST,
  port: env.DB_PORT,
  dialect: 'postgres',
  logging: false,
  define: { underscored: true },
  // Tablas de control en un esquema al que seguria_app no tiene acceso.
  migrationStorageTableSchema: 'seguria_meta',
  seederStorage: 'sequelize',
  seederStorageTableSchema: 'seguria_meta',
};

// Cada entorno (development, staging, production) tiene su propio .env,
// por lo que la misma configuración sirve para todos.
// Pendiente: cuando existan pruebas de integración, "test" debe usar su propia base (seguria_test).
module.exports = { development: config, test: config, production: config };
