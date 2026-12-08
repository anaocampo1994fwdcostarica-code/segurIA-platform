// Carga idempotente del contenido sintético de IA en seguria_manual, con las mismas barreras
// de identidad y marcador que las migraciones manuales.
const { Sequelize } = require('sequelize');
const {
  assertManualMigrationIdentity,
  assertManualTransactionIdentity,
  loadManualMigrationEnv,
} = require('./manual-migration-config');
const seeder = require('../database/seeders/20261209000001-synthetic-ai-content');

async function main() {
  const config = loadManualMigrationEnv();
  await assertManualMigrationIdentity(config);
  const sequelize = new Sequelize({
    username: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    database: config.DB_NAME,
    host: config.DB_HOST,
    port: config.DB_PORT,
    dialect: 'postgres',
    logging: false,
  });
  try {
    await sequelize.transaction(async (transaction) => {
      await assertManualTransactionIdentity(config, sequelize, transaction);
      await seeder.apply(sequelize, transaction);
    });
    console.log('Contenido sintético de IA verificado en el entorno manual.');
  } finally {
    await sequelize.close();
  }
}

if (require.main === module)
  main().catch((error) => {
    console.error(`Seed de IA rechazado: ${error.message}`);
    process.exitCode = 1;
  });

module.exports = { main };
