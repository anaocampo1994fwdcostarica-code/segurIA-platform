// Conexión de la APLICACIÓN a PostgreSQL con el usuario de mínimo privilegio (seguria_app).
const { Sequelize } = require('sequelize');
const env = require('../config/env');
const { buildPoolOptions, buildSslOptions } = require('../config/db-tls');

// TLS solo con DB_SSL_MODE=verify-full (CA obligatoria, rejectUnauthorized: true, servername = host).
// En modo 'disable' (local) no se agrega la clave: comportamiento idéntico al anterior.
const ssl = buildSslOptions({ mode: env.DB_SSL_MODE, ca: env.DB_SSL_CA, host: env.DB_HOST });

const sequelize = new Sequelize(env.DB_NAME, env.DB_APP_USER, env.DB_APP_PASSWORD, {
  host: env.DB_HOST,
  port: env.DB_PORT,
  dialect: 'postgres',
  logging: false, // Los logs de SQL pueden contener datos personales.
  define: { underscored: true },
  // acquire: espera máxima por una conexión; idle: liberación de conexiones inactivas (ms).
  pool: buildPoolOptions({ max: env.DB_POOL_MAX, idle: env.DB_POOL_IDLE_MS, acquire: env.DB_POOL_ACQUIRE_MS }),
  dialectOptions: {
    connectionTimeoutMillis: 5_000, // Tiempo máximo para abrir una conexión nueva.
    statement_timeout: 15_000, // PostgreSQL cancela consultas más largas.
    application_name: 'seguria-api',
    ...(ssl && { ssl }),
  },
});

module.exports = sequelize;
