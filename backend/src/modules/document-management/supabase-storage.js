// Adaptador de almacenamiento privado remoto para la demostración (ADR 0029). Usa la API de
// Storage de Supabase con fetch nativo (no la Data API) y un bucket PRIVADO. Cada archivo se cifra
// con AES-256-GCM ANTES de salir: el proveedor solo guarda texto cifrado. La clave del servicio
// vive solo en el backend; nunca hay URL públicas ni firmadas para el navegador.
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');

const MAGIC = Buffer.from('SGD1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const TIMEOUT_MS = 30_000;

function settings() {
  return {
    url: process.env.SUPABASE_STORAGE_URL,
    secret: process.env.SUPABASE_STORAGE_SECRET_KEY,
    bucket: process.env.SUPABASE_STORAGE_BUCKET,
    key: Buffer.from(process.env.DOCUMENT_ENCRYPTION_KEY ?? '', 'base64url'),
  };
}

// El nombre del objeto se autentica: un archivo cifrado no puede intercambiarse con otro.
function encrypt(name, plain) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', settings().key, iv);
  cipher.setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

function decrypt(name, stored) {
  if (!stored.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('formato_desconocido');
  const iv = stored.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = stored.subarray(MAGIC.length + IV_BYTES, MAGIC.length + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', settings().key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(stored.subarray(MAGIC.length + IV_BYTES + TAG_BYTES)), decipher.final()]);
}

function call(path, { method = 'GET', body, headers } = {}) {
  const { url, secret } = settings();
  return fetch(`${url}/storage/v1/${path}`, {
    method,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${secret}`, apikey: secret, ...headers },
  });
}

const objectPath = (name) => `object/${settings().bucket}/${name}`;
const failure = (code) => new Error(`storage_${code}`);

async function put(name, plain) {
  const response = await call(objectPath(name), {
    method: 'POST',
    body: encrypt(name, plain),
    headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' },
  });
  if (!response.ok) throw failure(response.status);
}

const isMissingObject = async (response) => (await response.json().catch(() => null))?.message === 'Object not found';

async function read(name) {
  const response = await call(objectPath(name));
  if (!response.ok) throw Object.assign(failure(response.status), { notFound: await isMissingObject(response) });
  return decrypt(name, Buffer.from(await response.arrayBuffer()));
}

/**
 * Solo «el objeto no existe» se considera borrado. Cualquier otra respuesta (incluido un bucket
 * inexistente) falla, para que una baja de cuenta no se dé por completa sin borrar los PDF.
 */
async function remove(name) {
  const response = await call(objectPath(name), { method: 'DELETE' });
  if (response.ok) return;
  if (!(await isMissingObject(response))) throw failure(response.status);
}

/** Antes de abrir el puerto: el bucket existe, es accesible y NO es público. */
async function assertPrivateBucket() {
  const response = await call(`bucket/${settings().bucket}`);
  if (!response.ok) throw failure(response.status);
  const bucket = await response.json();
  if (bucket?.public !== false) throw new Error('El bucket de documentos debe ser privado');
}

module.exports = { assertPrivateBucket, decrypt, encrypt, put, read, remove };
