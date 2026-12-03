// Tokens opacos de un solo propósito (refresh y recuperación de contraseña, ADR 0010).
// El valor en claro solo existe en memoria y en el canal hacia el usuario; en la base de
// datos se guarda únicamente su SHA-256 en hexadecimal.
const crypto = require('node:crypto');

const OPAQUE_TOKEN_BYTES = 32;
const OPAQUE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function generateOpaqueToken() {
  return crypto.randomBytes(OPAQUE_TOKEN_BYTES).toString('base64url');
}

function isOpaqueToken(value) {
  return typeof value === 'string' && OPAQUE_TOKEN_PATTERN.test(value);
}

function hashOpaqueToken(token) {
  if (!isOpaqueToken(token)) throw new TypeError('Formato de token opaco inválido');
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

module.exports = { OPAQUE_TOKEN_BYTES, generateOpaqueToken, hashOpaqueToken, isOpaqueToken };
