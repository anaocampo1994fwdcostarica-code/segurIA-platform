// Conexión de la APLICACIÓN a PostgreSQL con el usuario de mínimo privilegio (seguria_app).
const { Sequelize } = require('sequelize');
const env = require('../config/env');

const sequelize = new Sequelize(env.DB_NAME, env.DB_APP_USER, env.DB_APP_PASSWORD, {
  host: env.DB_HOST,
  port: env.DB_PORT,
  dialect: 'postgres',
  logging: false, // Los logs de SQL pueden contener datos personales.
  define: { underscored: true },
  pool: {
    max: env.DB_POOL_MAX,
    min: 0,
    acquire: 10_000, // Espera máxima para obtener una conexión del pool (ms).
    idle: 10_000, // Una conexión inactiva se libera después de este tiempo (ms).
  },
  dialectOptions: {
    connectionTimeoutMillis: 5_000, // Tiempo máximo para abrir una conexión nueva.
    statement_timeout: 15_000, // PostgreSQL cancela consultas más largas.
    application_name: 'seguria-api',
  },
});

module.exports = sequelize;
