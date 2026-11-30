// Carga estricta de archivos .env con archivos SINTÉTICOS en una carpeta temporal.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadEnvFilesStrict } = require('../../src/config/env-files');

describe('loadEnvFilesStrict', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-env-'));
    fs.writeFileSync(path.join(dir, 'a.env'), 'DB_NAME=seguria_test\nDB_APP_USER=seguria_test_app\n');
    fs.writeFileSync(path.join(dir, 'b.env'), 'DB_MIGRATOR_USER=seguria_test_migrator\n');
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('carga varios archivos en orden', () => {
    const target = {};
    const result = loadEnvFilesStrict(dir, ['a.env', 'b.env'], target);
    expect(result.loaded.sort()).toEqual(['DB_APP_USER', 'DB_MIGRATOR_USER', 'DB_NAME']);
    expect(result).toMatchObject({ conflicts: [], unexpected: [], missing: [] });
    expect(target).toEqual({
      DB_NAME: 'seguria_test',
      DB_APP_USER: 'seguria_test_app',
      DB_MIGRATOR_USER: 'seguria_test_migrator',
    });
  });

  test('una variable heredada IGUAL al archivo no es conflicto', () => {
    const target = { DB_NAME: 'seguria_test' };
    expect(loadEnvFilesStrict(dir, ['a.env'], target).conflicts).toEqual([]);
  });

  test('una variable heredada DISTINTA es conflicto y no se carga nada', () => {
    const target = { DB_NAME: 'seguria_dev' };
    const result = loadEnvFilesStrict(dir, ['a.env'], target);
    expect(result.conflicts).toEqual(['DB_NAME']);
    expect(target).toEqual({ DB_NAME: 'seguria_dev' });
  });

  test.each(['DB_MIGRATOR_PASSWORD', 'PGPASSWORD', 'PGDATABASE'])(
    'una variable heredada %s que el archivo no define se rechaza',
    (name) => {
      const target = { [name]: 'heredada' };
      const result = loadEnvFilesStrict(dir, ['a.env'], target);
      expect(result.unexpected).toEqual([name]);
      expect(target).toEqual({ [name]: 'heredada' });
    },
  );

  test('variables heredadas sin prefijo reservado (PATH…) no afectan', () => {
    const target = { PATH: '/bin', NODE_ENV: 'test' };
    expect(loadEnvFilesStrict(dir, ['a.env'], target).unexpected).toEqual([]);
  });

  test('un archivo inexistente se informa y no se carga nada', () => {
    const target = {};
    const result = loadEnvFilesStrict(dir, ['a.env', 'no-existe.env'], target);
    expect(result.missing).toEqual(['no-existe.env']);
    expect(target).toEqual({});
  });

  test('por defecto escribe en process.env', () => {
    fs.writeFileSync(path.join(dir, 'c.env'), 'SEGURIA_UNIT_ONLY=1\n');
    // process.env contiene DB_* sintéticas que c.env no define → se rechazan y no se carga nada.
    const result = loadEnvFilesStrict(dir, ['c.env']);
    expect(result.unexpected).toEqual(expect.arrayContaining(['DB_NAME', 'DB_APP_PASSWORD']));
    expect(process.env.SEGURIA_UNIT_ONLY).toBeUndefined();
  });
});
