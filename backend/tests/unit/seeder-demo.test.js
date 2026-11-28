// Seeder de demostración con un queryInterface SIMULADO (sin base real).
const seeder = require('../../src/database/seeders/20261127000001-demo-organization');

describe('seeder de organización de demostración', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  test('en producción lanza un error ANTES de insertar', async () => {
    process.env.NODE_ENV = 'production';
    const queryInterface = { bulkInsert: jest.fn() };
    await expect(seeder.up(queryInterface)).rejects.toThrow(/prohibido en producción/);
    expect(queryInterface.bulkInsert).not.toHaveBeenCalled();
  });

  test('inserta solo datos sintéticos con un id fijo', async () => {
    const queryInterface = { bulkInsert: jest.fn() };
    await seeder.up(queryInterface);
    const [table, rows] = queryInterface.bulkInsert.mock.calls[0];
    expect(table).toBe('organizations');
    expect(rows).toEqual([
      expect.objectContaining({ id: 'a0000000-0000-4000-8000-000000000001', legal_id: 'DEMO-0001' }),
    ]);
  });

  test('down elimina únicamente la fila del seeder (por id)', async () => {
    const queryInterface = { bulkDelete: jest.fn() };
    await seeder.down(queryInterface);
    expect(queryInterface.bulkDelete).toHaveBeenCalledWith('organizations', {
      id: 'a0000000-0000-4000-8000-000000000001',
    });
  });
});
