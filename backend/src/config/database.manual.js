// Configuración de Sequelize CLI exclusiva del entorno manual.
const { loadManualMigrationEnv } = require('./manual-migration-config');
const result = loadManualMigrationEnv();

module.exports = {
  manual: {
    username: result.DB_MIGRATOR_USER,
    password: result.DB_MIGRATOR_PASSWORD,
    database: result.DB_NAME,
    host: result.DB_HOST,
    port: result.DB_PORT,
    dialect: 'postgres',
    logging: false,
    define: { underscored: true },
    migrationStorageTableSchema: 'seguria_meta',
    seederStorage: 'sequelize',
    seederStorageTableSchema: 'seguria_meta',
  },
};
