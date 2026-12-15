// RNF-14: respaldo cifrado de la base de demostración (Supabase, solo datos sintéticos, Windows).
// Solo lee: pg_dump de los esquemas propios. No deja el volcado en claro en disco ni imprime
// credenciales. La clave de datos va, protegida con DPAPI, a otra carpeta.
//
// Uso (desde backend/): node scripts/protected-backup-demo.js
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { parseEnv } = require('node:util');
const { protectKeys, writePackage, unseal } = require('./recovery-package');

const PG_BIN = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const REQUIRED = ['DB_HOST', 'DB_MIGRATOR_USER', 'DB_MIGRATOR_PASSWORD', 'DB_SSL_CA_FILE'];

function assertTarget(env, local) {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Faltan en .env.demo.migrations: ${missing.join(', ')}`);
  if (!/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(env.DB_HOST)) {
    throw new Error('El destino no es el session pooler de Supabase');
  }
  if (!local || /onedrive/i.test(local)) throw new Error('LOCALAPPDATA no es un destino admitido');
}

function restrictedDirectory(dir, exec) {
  fs.mkdirSync(dir, { recursive: true });
  const owner = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  exec('icacls', [dir, '/inheritance:r', '/grant:r', `${owner}:(OI)(CI)F`], { stdio: 'ignore' });
  return dir;
}

function backup({ env, local, exec = execFileSync, protect = protectKeys, now = new Date() }) {
  assertTarget(env, local);
  const dump = exec(
    path.join(PG_BIN, 'pg_dump.exe'),
    ['-h', env.DB_HOST, '-p', env.DB_PORT || '5432', '-U', env.DB_MIGRATOR_USER, '-w', '-Fc'].concat(
      ['-n', 'seguria', '-n', 'seguria_meta'],
      env.DB_NAME || 'postgres',
    ),
    {
      // Sin variables PG* heredadas: podrían redirigir la conexión o relajar TLS.
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name))),
        PGPASSWORD: env.DB_MIGRATOR_PASSWORD,
        PGSSLMODE: 'verify-full',
        PGSSLROOTCERT: env.DB_SSL_CA_FILE,
      },
      maxBuffer: 512 * 2 ** 20,
    },
  );

  const root = path.join(local, 'SegurIA');
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 14);
  const target = path.join(restrictedDirectory(path.join(root, 'backups'), exec), `${stamp}-demo-protegido`);
  const keysFile = path.join(restrictedDirectory(path.join(root, 'keys'), exec), `${stamp}-demo.dpapi`);
  const dataKey = crypto.randomBytes(32);
  protect(keysFile, { dataKey: dataKey.toString('base64url') });
  const [entry] = writePackage(target, [{ name: 'seguria_demo.dump', data: dump }], dataKey);

  // Comprobación: descifrar en memoria y pedir a pg_restore el índice del volcado.
  const restored = unseal(fs.readFileSync(path.join(target, entry.file)), dataKey, entry.name);
  if (!restored.equals(dump)) throw new Error('El respaldo cifrado no coincide con el volcado');
  const listing = String(
    exec(path.join(PG_BIN, 'pg_restore.exe'), ['--list'], { input: restored, maxBuffer: 64 * 2 ** 20 }),
  );
  return {
    respaldo: target,
    claves: keysFile,
    bytes: dump.length,
    sha256: entry.sha256,
    tablasConDatos: (listing.match(/ TABLE DATA /g) ?? []).length,
    descifradoVerificado: true,
  };
}

/* istanbul ignore next -- punto de entrada del proceso */
if (require.main === module) {
  try {
    const env = parseEnv(fs.readFileSync(path.resolve(__dirname, '..', '.env.demo.migrations'), 'utf8'));
    console.log(JSON.stringify(backup({ env, local: process.env.LOCALAPPDATA })));
  } catch (error) {
    // El error de execFileSync incluye la salida de pg_dump, nunca la contraseña (va por entorno).
    console.error(`Respaldo interrumpido: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { assertTarget, backup };
