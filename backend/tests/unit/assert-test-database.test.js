const { assertTestDatabase, withTestDatabase } = require('../support/assert-test-database');

const goodIdentity = {
  database: 'seguria_test',
  currentUser: 'seguria_test_app',
  sessionUser: 'seguria_test_app',
  marker: 'seguria:test',
};

function makeSequelize(rows = [goodIdentity], queryError) {
  const sequelize = {
    query: jest.fn(async () => {
      if (queryError) throw queryError;
      return [rows];
    }),
    transaction: jest.fn(async (callback) => callback({ id: Symbol('transaction') })),
  };
  return sequelize;
}

function makeManagedSequelize(identitySequence = [[goodIdentity]]) {
  const events = [];
  const transactions = [];
  const sequelize = {
    query: jest.fn(async (_sql, options) => {
      events.push(['identity', options.transaction]);
      const result = identitySequence.shift();
      if (result instanceof Error) throw result;
      return [result];
    }),
    transaction: jest.fn(async (callback) => {
      const tx = { commit: jest.fn(), rollback: jest.fn() };
      transactions.push(tx);
      try {
        const result = await callback(tx);
        tx.commit();
        return result;
      } catch (error) {
        tx.rollback();
        throw error;
      }
    }),
    events,
    transactions,
  };
  return sequelize;
}

describe('withTestDatabase: identidad y entorno', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    jest.clearAllMocks();
  });

  test('identidad correcta en test permite el callback', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeSequelize();
    const cleanup = jest.fn(async () => 'cleaned');
    await expect(withTestDatabase(sequelize, cleanup)).resolves.toBe('cleaned');
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  test('respuesta externa no iterable rechaza, no limpia y simula rollback', async () => {
    process.env.NODE_ENV = 'test';
    const transaction = { commit: jest.fn(), rollback: jest.fn() };
    const sequelize = {
      query: jest.fn(async () => ({ database: 'seguria_test' })),
      transaction: jest.fn(async (callback) => {
        try {
          const result = await callback(transaction);
          transaction.commit();
          return result;
        } catch (error) {
          transaction.rollback();
          throw error;
        }
      }),
    };
    const cleanup = jest.fn();
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow('identidad de base incompleta o ambigua');
    expect(cleanup).not.toHaveBeenCalled();
    expect(transaction.rollback).toHaveBeenCalledTimes(1);
    expect(transaction.commit).not.toHaveBeenCalled();
  });

  test('callback inválido se rechaza antes de iniciar transacción o consulta', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeSequelize();
    await expect(withTestDatabase(sequelize, {})).rejects.toThrow(TypeError);
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(sequelize.query).not.toHaveBeenCalled();
  });

  test.each(['development', 'production', undefined])('rechaza NODE_ENV=%s antes de transacción', async (env) => {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
    const sequelize = makeSequelize();
    const cleanup = jest.fn();
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow('NODE_ENV no es test');
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(cleanup).not.toHaveBeenCalled();
  });

  test.each([
    ['base dev', { database: 'seguria_dev' }],
    ['base manual', { database: 'seguria_manual' }],
    ['base desconocida', { database: 'other' }],
    ['current_user', { currentUser: 'seguria_app' }],
    ['session_user', { sessionUser: 'postgres' }],
    ['marcador ausente', { marker: null }],
    ['marcador incorrecto', { marker: 'seguria:manual' }],
    ['nulos', { currentUser: null }],
    ['tipo inesperado', { database: 17 }],
  ])('rechaza %s sin ejecutar callback', async (_label, override) => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeSequelize([{ ...goodIdentity, ...override }]);
    const cleanup = jest.fn();
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow('Limpieza bloqueada');
    expect(cleanup).not.toHaveBeenCalled();
  });

  test.each([
    ['error consulta', [], new Error('query failed')],
    ['vacío', [], undefined],
    ['incompleto', [{ database: 'seguria_test' }], undefined],
    ['ambiguo', [goodIdentity, goodIdentity], undefined],
    ['resultado nulo', [null], undefined],
  ])('rechaza resultado %s sin ejecutar callback', async (_label, rows, error) => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeSequelize(rows, error);
    const cleanup = jest.fn();
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow();
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('valida antes del callback y comparte la misma transacción por referencia', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize();
    const cleanup = jest.fn(async (tx) => {
      sequelize.events.push(['cleanup', tx]);
      return 'value';
    });
    await expect(withTestDatabase(sequelize, cleanup)).resolves.toBe('value');
    expect(sequelize.events.map(([name]) => name)).toEqual(['identity', 'cleanup']);
    expect(sequelize.events[0][1]).toBe(sequelize.events[1][1]);
    expect(sequelize.transactions[0].commit).toHaveBeenCalledTimes(1);
    expect(sequelize.transactions[0].rollback).not.toHaveBeenCalled();
  });

  test('callback fallido propaga error, simula rollback y no commit', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize();
    const failure = new Error('cleanup failed');
    await expect(
      withTestDatabase(sequelize, () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(sequelize.transactions[0].rollback).toHaveBeenCalledTimes(1);
    expect(sequelize.transactions[0].commit).not.toHaveBeenCalled();
  });

  test('identidad inválida no invoca cleanup ni confirma', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize([[{ ...goodIdentity, database: 'seguria_dev' }]]);
    const cleanup = jest.fn();
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow();
    expect(cleanup).not.toHaveBeenCalled();
    expect(sequelize.transactions[0].commit).not.toHaveBeenCalled();
    expect(sequelize.transactions[0].rollback).toHaveBeenCalledTimes(1);
  });

  test('cada limpieza revalida y adquiere una transacción nueva', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize([[goodIdentity], [goodIdentity]]);
    const received = [];
    await withTestDatabase(sequelize, (tx) => received.push(tx));
    await withTestDatabase(sequelize, (tx) => received.push(tx));
    expect(sequelize.query).toHaveBeenCalledTimes(2);
    expect(received).toHaveLength(2);
    expect(received[0]).not.toBe(received[1]);
    expect(sequelize.transactions).toHaveLength(2);
  });

  test('segunda limpieza rechaza una identidad cambiada sin reutilizar autorización', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize([[goodIdentity], [{ ...goodIdentity, marker: null }]]);
    const cleanup = jest.fn();
    await withTestDatabase(sequelize, cleanup);
    await expect(withTestDatabase(sequelize, cleanup)).rejects.toThrow();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(sequelize.transactions[1].rollback).toHaveBeenCalledTimes(1);
  });

  test('espera el callback asíncrono antes de confirmar', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize();
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    let complete = false;
    const operation = withTestDatabase(sequelize, async () => {
      await pending;
      complete = true;
    });
    await Promise.resolve();
    expect(sequelize.transactions).toHaveLength(1);
    expect(sequelize.transactions[0].commit).not.toHaveBeenCalled();
    finish();
    await operation;
    expect(complete).toBe(true);
    expect(sequelize.transactions[0].commit).toHaveBeenCalledTimes(1);
  });

  test('assertTestDatabase conserva el contrato de identidad y transacción', async () => {
    process.env.NODE_ENV = 'test';
    const sequelize = makeManagedSequelize();
    await expect(assertTestDatabase(sequelize)).resolves.toBe(sequelize.transactions[0]);
    expect(sequelize.query.mock.calls[0][1].transaction).toBe(sequelize.transactions[0]);
  });
});

describe('assertTestDatabase: respuestas de identidad inválidas', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  test.each([
    ['respuesta que no es arreglo', { response: { database: 'seguria_test' } }],
    ['arreglo vacío', { response: [] }],
    ['múltiples filas', { response: [goodIdentity, goodIdentity] }],
    ['fila nula', { response: [null] }],
    ['fila inválida', { response: ['not-an-identity-object'] }],
  ])('rechaza %s dentro de la transacción', async (_label, { response }) => {
    process.env.NODE_ENV = 'test';
    const sequelize = {
      query: jest.fn(async () => response),
      transaction: jest.fn(async (callback) => callback({})),
    };
    await expect(assertTestDatabase(sequelize)).rejects.toThrow('identidad de base incompleta o ambigua');
    expect(sequelize.query).toHaveBeenCalledTimes(1);
  });
});
