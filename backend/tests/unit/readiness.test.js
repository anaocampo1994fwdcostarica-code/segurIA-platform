// Comprobación de PostgreSQL con la conexión SIMULADA (sin base real).
jest.mock('../../src/database/connection', () => ({ query: jest.fn() }));

const sequelize = require('../../src/database/connection');
const { isDatabaseReady } = require('../../src/database/readiness');

describe('isDatabaseReady', () => {
  afterEach(() => jest.useRealTimers());

  test('true cuando SELECT 1 responde', async () => {
    sequelize.query.mockResolvedValue([[{ '?column?': 1 }]]);
    await expect(isDatabaseReady()).resolves.toBe(true);
    expect(sequelize.query).toHaveBeenCalledWith('SELECT 1');
  });

  test('false (sin propagar el error interno) cuando la consulta falla', async () => {
    sequelize.query.mockRejectedValue(new Error('password authentication failed'));
    await expect(isDatabaseReady()).resolves.toBe(false);
  });

  test('false cuando se supera el tiempo límite', async () => {
    jest.useFakeTimers();
    sequelize.query.mockReturnValue(new Promise(() => {}));
    const pending = isDatabaseReady(3_000);
    jest.advanceTimersByTime(3_000);
    await expect(pending).resolves.toBe(false);
  });

  test('peticiones simultáneas comparten UNA sola consulta', async () => {
    let resolveQuery;
    sequelize.query.mockReturnValue(
      new Promise((resolve) => {
        resolveQuery = resolve;
      }),
    );
    const results = Promise.all([isDatabaseReady(), isDatabaseReady(), isDatabaseReady()]);
    resolveQuery();
    await expect(results).resolves.toEqual([true, true, true]);
    expect(sequelize.query).toHaveBeenCalledTimes(1);
  });

  test('tras terminar, la siguiente comprobación es nueva', async () => {
    sequelize.query.mockResolvedValue([]);
    await isDatabaseReady();
    await isDatabaseReady();
    expect(sequelize.query).toHaveBeenCalledTimes(2);
  });
});
