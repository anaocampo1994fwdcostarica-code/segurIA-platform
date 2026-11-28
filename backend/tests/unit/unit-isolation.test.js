// Las pruebas unitarias no usan PostgreSQL real ni archivos privados.
const { Sequelize } = require('sequelize');

describe('aislamiento de las pruebas unitarias', () => {
  test('usan configuración sintética, sin credenciales del migrador', () => {
    expect(process.env.DB_PORT).toBe('1');
    expect(process.env.DB_APP_PASSWORD).toBe('unit-test-synthetic-value');
    expect(process.env.DB_MIGRATOR_USER).toBeUndefined();
    expect(process.env.DB_MIGRATOR_PASSWORD).toBeUndefined();
  });

  test('una conexión accidental falla (puerto cerrado), nunca llega a una base real', async () => {
    const sequelize = require('../../src/database/connection');
    expect(sequelize).toBeInstanceOf(Sequelize);
    expect(Number(sequelize.config.port)).toBe(1);
    await expect(sequelize.authenticate()).rejects.toThrow();
    await sequelize.close();
  });
});
