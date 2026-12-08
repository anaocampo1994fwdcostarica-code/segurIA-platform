// Verificador SCRAM-SHA-256 de PostgreSQL (el mismo formato que produce `\password` / PQencryptPasswordConn).
// Solo `node:crypto`; sin dependencias. Nunca imprime la contraseña ni el verificador.
'use strict';
const crypto = require('node:crypto');

const DEFAULT_ITERATIONS = 4096;
const SALT_BYTES = 16;
// Formato de contraseña remota que exige el backend en demo (32-128 caracteres Base64URL).
const PASSWORD_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const VERIFIER_PATTERN = /^SCRAM-SHA-256\$\d+:[A-Za-z0-9+/]+={0,2}\$[A-Za-z0-9+/]+={0,2}:[A-Za-z0-9+/]+={0,2}$/;

const hmac = (key, message) => crypto.createHmac('sha256', key).update(message).digest();

/**
 * @param {string} password contraseña en claro (ASCII; SASLprep es la identidad para ese alfabeto)
 * @param {{ salt?: Buffer, iterations?: number }} [options] solo las pruebas inyectan una sal fija
 * @returns {string} `SCRAM-SHA-256$<iter>:<salt b64>$<StoredKey b64>:<ServerKey b64>`
 */
function scramSha256Verifier(
  password,
  { salt = crypto.randomBytes(SALT_BYTES), iterations = DEFAULT_ITERATIONS } = {},
) {
  if (typeof password !== 'string' || !/^[\x21-\x7e]+$/.test(password)) {
    throw new Error('La contraseña debe ser texto ASCII imprimible sin espacios.');
  }
  if (!Number.isInteger(iterations) || iterations < 4096) throw new Error('Iteraciones insuficientes (mínimo 4096).');
  if (!Buffer.isBuffer(salt) || salt.length < 16) throw new Error('La sal debe tener al menos 16 bytes.');
  const salted = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, 32, 'sha256');
  const storedKey = crypto.createHash('sha256').update(hmac(salted, 'Client Key')).digest();
  const serverKey = hmac(salted, 'Server Key');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

/** Secreto CSPRNG en Base64URL sin relleno (32 bytes → 43 caracteres). */
function generateSecret(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

module.exports = { PASSWORD_PATTERN, VERIFIER_PATTERN, generateSecret, scramSha256Verifier };
