// RNF-14: guardas del simulacro de restauración. No arranca PostgreSQL ni lee respaldos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  checkEncrypted,
  checkFiles,
  countCopyRows,
  recoveryBase,
  removeRunDirectory,
  sourceFromListing,
  succeeded,
} = require('../../scripts/recovery-guards');
const { encryptPolicyNumber } = require('../../src/shared/crypto/policy-number-crypto');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-drill-test-'));

test('solo admite respaldos de las bases locales sintéticas', () => {
  expect(sourceFromListing(';\n;     dbname: seguria_manual\n;')).toMatchObject({ app: 'seguria_manual_app' });
  expect(sourceFromListing(';     dbname: seguria_dev\n')).toMatchObject({ migrator: 'seguria_migrator' });
  for (const listing of [';     dbname: postgres\n', ';     dbname: __proto__\n', 'sin cabecera']) {
    expect(() => sourceFromListing(listing)).toThrow(/base sintética/);
  }
});

test('cuenta las filas de cada bloque COPY, también tablas vacías', () => {
  const sql =
    'SET x;\nCOPY public.users (id) FROM stdin;\n1\n2\n\\.\nCOPY seguria_meta."SequelizeMeta" (name) FROM stdin;\n\\.\n';
  expect(countCopyRows(sql)).toEqual({ 'public.users': 2, 'seguria_meta.SequelizeMeta': 0 });
});

test('el área de recuperación queda fuera de OneDrive', () => {
  expect(recoveryBase({ LOCALAPPDATA: os.tmpdir() })).toBe(path.resolve(os.tmpdir(), 'SegurIA', 'recovery'));
  expect(() => recoveryBase({ LOCALAPPDATA: path.join(os.tmpdir(), 'OneDrive') })).toThrow(/OneDrive/);
  expect(() => recoveryBase({})).toThrow();
});

test('solo borra carpetas hijas directas del área y marcadas por el simulacro', () => {
  const base = temp();
  const run = path.join(base, 'run');
  fs.mkdirSync(run);
  expect(() => removeRunDirectory(base, run)).toThrow(/rechaza/);
  fs.writeFileSync(path.join(run, '.seguria-recovery'), 'x');
  expect(() => removeRunDirectory(path.join(base, 'otra'), run)).toThrow(/rechaza/);
  expect(() => removeRunDirectory(base, base)).toThrow(/rechaza/);
  removeRunDirectory(base, run);
  expect(fs.existsSync(run)).toBe(false);
  fs.rmSync(base, { recursive: true, force: true });
});

test('distingue archivos correctos, alterados, ausentes y sin registro', () => {
  const base = temp();
  const storage = path.join(base, 'storage');
  fs.mkdirSync(storage);
  fs.writeFileSync(path.join(storage, 'a.pdf'), 'abc');
  fs.writeFileSync(path.join(storage, 'b.pdf'), 'xyz');
  fs.writeFileSync(path.join(storage, 'huerfano.pdf'), '0');
  const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const rows = ['a.pdf', 'b.pdf', 'c.pdf'].map((key) => ({ storage_key: key, sha256: abc, size_bytes: '3' }));
  expect(checkFiles(rows, storage, path.join(base, 'copia'))).toEqual({
    registrados: 3,
    correctos: 1,
    ausentes: 1,
    alterados: 1,
    sinRegistro: 1,
  });
  fs.rmSync(base, { recursive: true, force: true });
});

test('no aprueba un simulacro con diferencias o sin limpieza', () => {
  const ok = {
    datos: { diferencias: [] },
    esquema: { sin_validar: 0, indices_invalidos: 0 },
    migraciones: { historialCoherente: true, trasActualizar: 28, disponibles: 28 },
    relaciones: { usuarios_sin_rol_coherente: 0 },
    privilegios: { auditoriaSinBorrado: true },
    limpieza: { carpetaEliminada: true },
  };
  expect(succeeded(ok)).toBe(true);
  expect(succeeded({ ...ok, datos: { diferencias: [{}] } })).toBe(false);
  expect(succeeded({ ...ok, limpieza: { carpetaEliminada: false } })).toBe(false);
  expect(succeeded({ ...ok, privilegios: undefined })).toBe(false);
  expect(succeeded({ ...ok, archivos: { ausentes: 1, alterados: 0 } })).toBe(false);
  expect(succeeded({ ...ok, archivos: { ausentes: 0, alterados: 1 } })).toBe(false);
  const cifrado = { descifrado: 'verificado', campos: [{ cifrados: 2, descifrados: 0 }] };
  expect(succeeded({ ...ok, cifrado })).toBe(false);
});

test('el descifrado usa el mismo formato que la aplicación y detecta una clave distinta', async () => {
  const base = temp();
  const key = () => require('node:crypto').randomBytes(32).toString('base64url');
  const keys = { POLICY_NUMBER_ENCRYPTION_KEY: key(), POLICY_NUMBER_HMAC_KEY: key() };
  const { encrypted } = encryptPolicyNumber('SINT-001', keys);
  const client = { query: async (sql) => ({ rows: sql.includes('FROM policies') ? [{ value: encrypted }] : [] }) };
  const envFile = path.join(base, 'claves');

  const check = async (value) => {
    fs.writeFileSync(envFile, `POLICY_NUMBER_ENCRYPTION_KEY=${value}\n`);
    return (await checkEncrypted(client, envFile)).campos[0];
  };
  expect(await check(keys.POLICY_NUMBER_ENCRYPTION_KEY)).toMatchObject({ cifrados: 1, descifrados: 1 });
  expect(await check(key())).toMatchObject({ cifrados: 1, descifrados: 0 });
  expect((await checkEncrypted(client)).descifrado).toMatch(/no verificado/);
  fs.writeFileSync(envFile, 'OTRA=1\n');
  await expect(checkEncrypted(client, envFile)).rejects.toThrow(/POLICY_NUMBER_ENCRYPTION_KEY/);
  fs.rmSync(base, { recursive: true, force: true });
});

test('desde un paquete no se aprueba sin descifrado verificado', () => {
  const report = {
    datos: { diferencias: [] },
    esquema: { sin_validar: 0, indices_invalidos: 0 },
    migraciones: { historialCoherente: true, trasActualizar: 28, disponibles: 28 },
    relaciones: { usuarios_sin_rol_coherente: 0 },
    privilegios: { auditoria: true },
    limpieza: { carpetaEliminada: true },
    cifrado: { descifrado: 'verificado', campos: [] },
    paquete: { entradas: 1 },
  };
  expect(succeeded(report)).toBe(true);
  expect(succeeded({ ...report, cifrado: { descifrado: 'no verificado', campos: [] } })).toBe(false);
  expect(succeeded({ ...report, aplicacion: { correcta: false } })).toBe(false);
});
