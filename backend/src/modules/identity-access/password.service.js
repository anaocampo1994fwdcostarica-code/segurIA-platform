const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_LENGTH = 64;
const MAX_PASSWORD_BYTES = 72;

// Lista local derivada de SecLists (MIT); procedencia en data/common-passwords.NOTICE.md.
const COMMON_PASSWORDS = new Set(
  fs
    .readFileSync(path.join(__dirname, 'data', 'common-passwords.txt'), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean),
);

// NIST SP 800-63B-4: rechaza contraseñas comunes y las formadas por la repetición de un
// mismo bloque. Se aplica al ELEGIR una contraseña (registro y restablecimiento), nunca al
// iniciar sesión: una contraseña ya guardada no se rechaza retroactivamente.
function isCommonPassword(password) {
  if (typeof password !== 'string') return false;
  const normalized = password.toLowerCase();
  return COMMON_PASSWORDS.has(normalized) || /^(.+?)\1+$/su.test(normalized);
}

function validatePassword(password) {
  if (typeof password !== 'string') throw new TypeError('La contraseña debe ser texto');
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error('La contraseña es demasiado corta');
  if (password.length > MAX_PASSWORD_LENGTH) throw new Error('La contraseña es demasiado larga');
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new Error('La contraseña supera el límite UTF-8 permitido');
  }
  if (isCommonPassword(password)) throw new Error('La contraseña es demasiado común');
}

async function hashPassword(password) {
  validatePassword(password);
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function comparePassword(password, passwordHash) {
  if (typeof password !== 'string' || typeof passwordHash !== 'string') return false;
  return bcrypt.compare(password, passwordHash);
}

module.exports = {
  BCRYPT_ROUNDS,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  MAX_PASSWORD_BYTES,
  isCommonPassword,
  validatePassword,
  hashPassword,
  comparePassword,
};
