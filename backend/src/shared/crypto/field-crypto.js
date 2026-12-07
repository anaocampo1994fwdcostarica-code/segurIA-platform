// Cifrado autenticado (AES-256-GCM) de resultados y mensajes de IA.
// La clave se deriva con HKDF y separación de dominio de la clave de cifrado de pólizas: no se
// reutiliza la clave original ni se exige un secreto nuevo. Sin ella, la IA queda no disponible.
const { createCipheriv, createDecipheriv, hkdfSync, randomBytes } = require('node:crypto');
const env = require('../../config/env');
const AppError = require('../errors/AppError');

function key() {
  if (!env.POLICY_NUMBER_ENCRYPTION_KEY)
    throw new AppError(503, 'AI_STORAGE_UNAVAILABLE', 'El almacenamiento cifrado no está configurado');
  const master = Buffer.from(env.POLICY_NUMBER_ENCRYPTION_KEY, 'base64url');
  return Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), 'seguria:ai-data:v1', 32));
}

function encryptJson(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url')).join('.');
}

function decryptJson(payload) {
  const [version, iv, tag, data] = String(payload).split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Formato cifrado no reconocido');
  const bytes = (value) => Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key(), bytes(iv), { authTagLength: 16 });
  decipher.setAuthTag(bytes(tag));
  return JSON.parse(Buffer.concat([decipher.update(bytes(data)), decipher.final()]).toString('utf8'));
}

module.exports = { assertAvailable: () => void key(), decryptJson, encryptJson };
