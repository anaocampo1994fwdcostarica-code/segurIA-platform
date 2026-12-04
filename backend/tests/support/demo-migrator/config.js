// Configuración de sequelize-cli para las pruebas del contrato del preload (sin red, sin credenciales reales).
'use strict';
module.exports = {
  demo: {
    username: 'seguria_demo_migrator.ref',
    password: 'sintetica',
    database: 'postgres',
    host: '127.0.0.1',
    port: 5432,
    dialect: 'postgres',
    dialectModule: require('./fake-pg'),
    logging: false,
    pool: { max: 1, min: 0 },
    migrationStorageTableSchema: process.env.FAKE_PG_META_SCHEMA || 'seguria_meta',
    seederStorage: 'none',
  },
};
