const { assertManualMigrationIdentity, loadManualMigrationEnv } = require('../../src/config/manual-migration-config');
const { operationArgs } = require('../../src/config/run-manual-migration');

const validEnv = {
  NODE_ENV: 'development',
  APP_ENV: 'manual',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5432',
  DB_NAME: 'seguria_manual',
  DB_MIGRATOR_USER: 'seguria_manual_migrator',
  DB_MIGRATOR_PASSWORD: 'synthetic-migrator-password',
};

function loader() {
  return { missing: [], conflicts: [], unexpected: [] };
}

class FakeClient {
  static identity = {
    database: 'seguria_manual',
    currentUser: 'seguria_manual_migrator',
    sessionUser: 'seguria_manual_migrator',
    marker: 'seguria:manual',
  };

  constructor() {
    this.ended = false;
  }

  async connect() {}

  async query() {
    return { rows: [FakeClient.identity] };
  }

  async end() {
    this.ended = true;
  }
}

describe('manual migration configuration', () => {
  test('acepta configuración manual válida con host y puerto exactos', () => {
    expect(loadManualMigrationEnv({ ...validEnv }, loader)).toMatchObject({
      DB_NAME: 'seguria_manual',
      DB_MIGRATOR_USER: 'seguria_manual_migrator',
    });
  });

  test.each([
    ['DB_HOST', 'localhost'],
    ['DB_PORT', '5433'],
    ['DB_NAME', 'seguria_dev'],
    ['DB_MIGRATOR_USER', 'seguria_app'],
  ])('rechaza %s incompatible', (name, value) => {
    expect(() => loadManualMigrationEnv({ ...validEnv, [name]: value }, loader)).toThrow();
  });

  test('rechaza una credencial de aplicación heredada', () => {
    expect(() =>
      loadManualMigrationEnv({ ...validEnv, DB_APP_PASSWORD: 'crossed' }, () => ({
        missing: [],
        conflicts: [],
        unexpected: ['DB_APP_PASSWORD'],
      })),
    ).toThrow();
  });

  test('comprueba identidad efectiva y cierra la conexión', async () => {
    await expect(assertManualMigrationIdentity(validEnv, FakeClient)).resolves.toBeUndefined();
  });

  test('rechaza identidad, marcador o usuario incorrectos', async () => {
    FakeClient.identity = { ...FakeClient.identity, marker: null };
    await expect(assertManualMigrationIdentity(validEnv, FakeClient)).rejects.toThrow('Identidad manual rechazada');
    FakeClient.identity = {
      database: 'seguria_manual',
      currentUser: 'seguria_manual_migrator',
      sessionUser: 'seguria_manual_migrator',
      marker: 'seguria:manual',
    };
  });

  test('rechaza session_user incorrecto', async () => {
    FakeClient.identity = { ...FakeClient.identity, sessionUser: 'postgres' };
    await expect(assertManualMigrationIdentity(validEnv, FakeClient)).rejects.toThrow('Identidad manual rechazada');
    FakeClient.identity = {
      database: 'seguria_manual',
      currentUser: 'seguria_manual_migrator',
      sessionUser: 'seguria_manual_migrator',
      marker: 'seguria:manual',
    };
  });

  test('propaga fallos de conexión sin continuar', async () => {
    class FailingClient extends FakeClient {
      async connect() {
        throw new Error('connection refused');
      }
    }
    await expect(assertManualMigrationIdentity(validEnv, FailingClient)).rejects.toThrow('connection refused');
  });

  test('solo permite operaciones fijas sin argumentos de sustitución', () => {
    expect(operationArgs(['migrate'])).toEqual(expect.arrayContaining(['db:migrate', '--config', '--env', 'manual']));
    expect(operationArgs(['migrate', '--env', 'development'])).toBeNull();
    expect(operationArgs(['migrate:undo', '--config', 'otro.js'])).toBeNull();
  });
});
