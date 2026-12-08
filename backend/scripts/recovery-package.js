// RNF-14: paquete de respaldo cifrado (AES-256-GCM) y protección de claves con DPAPI de Windows.
// La clave de datos y las claves de la aplicación nunca se guardan junto al respaldo.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MANIFEST = 'manifest.enc';
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');

function seal(plain, key, context) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

function unseal(blob, key, context) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]);
}

// Como máximo una subcarpeta y sin saltos de ruta.
const isSafeName = (name) =>
  /^[\w.-]+(\/[\w.-]+)?$/.test(name) && !name.split('/').some((part) => part === '.' || part === '..');

/** @param {{ name: string, data: Buffer }[]} entries */
function writePackage(dir, entries, key) {
  fs.mkdirSync(dir);
  const manifest = entries.map(({ name, data }, index) => {
    if (!isSafeName(name)) throw new Error('Nombre de entrada no admitido');
    const file = `${index}.enc`;
    fs.writeFileSync(path.join(dir, file), seal(data, key, name));
    return { name, file, bytes: data.length, sha256: hash(data) };
  });
  fs.writeFileSync(path.join(dir, MANIFEST), seal(Buffer.from(JSON.stringify(manifest)), key, MANIFEST));
  return manifest;
}

/** Descifra en `destination` y comprueba cada suma de verificación. */
function readPackage(dir, key, destination) {
  const manifest = JSON.parse(unseal(fs.readFileSync(path.join(dir, MANIFEST)), key, MANIFEST));
  for (const entry of manifest) {
    if (!isSafeName(entry.name)) throw new Error('Nombre de entrada no admitido');
    const data = unseal(fs.readFileSync(path.join(dir, path.basename(entry.file))), key, entry.name);
    if (hash(data) !== entry.sha256) throw new Error('Suma de verificación incorrecta');
    const target = path.join(destination, entry.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data, { mode: 0o600 });
  }
  return manifest;
}

// DPAPI con ámbito de usuario. El material viaja por stdin/stdout, nunca en la línea de comandos.
function dpapi(operation, data) {
  const script = `Add-Type -AssemblyName System.Security
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${operation}($bytes, $null, 'CurrentUser'))`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: data.toString('base64'),
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0 || !result.stdout.trim()) throw new Error(`DPAPI no disponible (${operation})`);
  return Buffer.from(result.stdout.trim(), 'base64');
}

const protectKeys = (file, keys) =>
  fs.writeFileSync(file, dpapi('Protect', Buffer.from(JSON.stringify(keys))), { flag: 'wx', mode: 0o600 });
const unprotectKeys = (file) => JSON.parse(dpapi('Unprotect', fs.readFileSync(file)));

module.exports = { protectKeys, readPackage, seal, unprotectKeys, unseal, writePackage };
