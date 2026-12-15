// Respaldo cifrado de la base de demostración. Sin red, Supabase ni DPAPI: todo simulado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertTarget, backup } = require('../../scripts/protected-backup-demo');

const env = {
  DB_HOST: 'aws-0-us-west-2.pooler.supabase.com',
  DB_MIGRATOR_USER: 'migrador',
  DB_MIGRATOR_PASSWORD: 'clave-ficticia',
  DB_SSL_CA_FILE: 'C:\\certs\\ca.crt',
};
const dump = Buffer.from('volcado sintético');
let local;

beforeEach(() => {
  local = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-demo-backup-'));
});
afterEach(() => fs.rmSync(local, { recursive: true, force: true }));

test.each([
  [{ ...env, DB_MIGRATOR_PASSWORD: '' }, 'C:\\datos', /DB_MIGRATOR_PASSWORD/],
  [{ ...env, DB_HOST: '127.0.0.1' }, 'C:\\datos', /pooler/],
  [env, undefined, /LOCALAPPDATA/],
  [env, 'C:\\Users\\x\\OneDrive\\datos', /LOCALAPPDATA/],
])('rechaza un destino no admitido', (values, folder, message) => {
  expect(() => assertTarget(values, folder)).toThrow(message);
});

test('cifra el volcado, exige TLS verify-full y no deja la contraseña en los argumentos', () => {
  const calls = [];
  const keys = [];
  const exec = (file, args, options) => {
    calls.push({ file, args, options });
    if (file.endsWith('pg_dump.exe')) return dump;
    if (file.endsWith('pg_restore.exe')) return Buffer.from('1; 0 0 TABLE DATA seguria users x\n');
    return Buffer.alloc(0);
  };

  const result = backup({ env, local, exec, protect: (file, value) => keys.push({ file, value }) });

  expect(result).toMatchObject({ bytes: dump.length, tablasConDatos: 1, descifradoVerificado: true });
  const [pgDump] = calls.filter(({ file }) => file.endsWith('pg_dump.exe'));
  expect(pgDump.options.env.PGSSLMODE).toBe('verify-full');
  expect(pgDump.args.join(' ')).not.toContain(env.DB_MIGRATOR_PASSWORD);
  const stored = fs.readdirSync(result.respaldo).map((name) => fs.readFileSync(path.join(result.respaldo, name)));
  expect(stored.some((data) => data.includes(dump))).toBe(false);
  expect(keys[0].file).toBe(result.claves);
  expect(path.dirname(result.claves)).not.toBe(path.dirname(result.respaldo));
});
