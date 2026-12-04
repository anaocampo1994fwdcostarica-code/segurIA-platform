// Configuración de sequelize-cli EXCLUSIVA del entorno remoto de demostración (ADR 0020).
// Solo se usa a través de src/config/run-demo-migration.js (npm run db:demo:migrate*).
const { buildDemoSequelizeConfig, loadDemoMigrationEnv } = require('./demo-migration-config');

module.exports = { demo: buildDemoSequelizeConfig(loadDemoMigrationEnv()) };
