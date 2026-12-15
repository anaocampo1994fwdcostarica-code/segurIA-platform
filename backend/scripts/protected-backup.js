// RNF-14: respaldo cifrado de seguria_manual y sus PDF privados (solo datos sintéticos, Windows).
// No deja el volcado en claro en disco. Las claves van, protegidas con DPAPI, a otra carpeta.
//
// Uso (desde backend/, con el backend manual detenido): node scripts/protected-backup.js
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { parseEnv } = require('node:util');
const { protectKeys, writePackage } = require('./recovery-package');

const backendDir = path.resolve(__dirname, '..');
const envFile = (name) => parseEnv(fs.readFileSync(path.join(backendDir, name), 'utf8'));

const isListening = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => resolve(Boolean(socket.destroy())));
    socket.once('error', () => resolve(false));
  });

function restrictedDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const owner = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  execFileSync('icacls', [dir, '/inheritance:r', '/grant:r', `${owner}:(OI)(CI)F`], { stdio: 'ignore' });
  return dir;
}

async function main() {
  const local = process.env.LOCALAPPDATA;
  if (!local || /onedrive/i.test(local)) throw new Error('LOCALAPPDATA no es un destino admitido');
  const migrator = envFile('.env.manual.migrations');
  const runtime = envFile('.env.manual');
  if (migrator.DB_NAME !== 'seguria_manual') throw new Error('Solo se respalda seguria_manual');
  if (!runtime.POLICY_NUMBER_ENCRYPTION_KEY || !runtime.POLICY_NUMBER_HMAC_KEY) {
    throw new Error('Faltan las claves de pólizas: el respaldo no sería recuperable');
  }
  if (await isListening(Number(runtime.PORT))) {
    throw new Error('Detenga el backend manual: base y archivos deben ser coherentes');
  }

  const root = path.join(local, 'SegurIA');
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const dump = execFileSync(
    path.join('C:\\Program Files\\PostgreSQL\\17\\bin', 'pg_dump.exe'),
    ['-h', '127.0.0.1', '-p', '5432', '-U', migrator.DB_MIGRATOR_USER, '-w', '-Fc', 'seguria_manual'],
    {
      // Sin variables PG* heredadas: podrían redirigir la conexión a otro servidor.
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name))),
        PGPASSWORD: migrator.DB_MIGRATOR_PASSWORD,
      },
      maxBuffer: 512 * 2 ** 20,
    },
  );
  const storage = runtime.DOCUMENT_STORAGE_PATH || path.join(root, 'private-storage', 'manual');
  const files = fs.readdirSync(storage, { withFileTypes: true }).filter((item) => item.isFile());
  const entries = [
    { name: 'seguria_manual.dump', data: dump },
    ...files.map(({ name }) => ({ name: `storage/${name}`, data: fs.readFileSync(path.join(storage, name)) })),
  ];

  const dataKey = crypto.randomBytes(32);
  const target = path.join(restrictedDirectory(path.join(root, 'backups')), `${stamp}-protegido`);
  const keysFile = path.join(restrictedDirectory(path.join(root, 'keys')), `${stamp}.dpapi`);
  const n8nKey = path.join(root, 'n8n', 'encryption-key');
  protectKeys(keysFile, {
    dataKey: dataKey.toString('base64url'),
    POLICY_NUMBER_ENCRYPTION_KEY: runtime.POLICY_NUMBER_ENCRYPTION_KEY,
    POLICY_NUMBER_HMAC_KEY: runtime.POLICY_NUMBER_HMAC_KEY,
    n8nEncryptionKey: fs.existsSync(n8nKey) ? fs.readFileSync(n8nKey, 'utf8') : null,
  });
  writePackage(target, entries, dataKey);
  console.log(
    JSON.stringify({
      respaldo: target,
      claves: keysFile,
      pdf: files.length,
      bytes: entries.reduce((total, { data }) => total + data.length, 0),
      claveN8n: fs.existsSync(n8nKey),
    }),
  );
}

main().catch((error) => {
  console.error(`Respaldo interrumpido: ${error.message}`);
  process.exitCode = 1;
});
