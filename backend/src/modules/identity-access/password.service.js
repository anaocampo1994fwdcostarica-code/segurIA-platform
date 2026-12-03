const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_LENGTH = 64;
const MAX_PASSWORD_BYTES = 72;

function validatePassword(password) {
  if (typeof password !== 'string') throw new TypeError('La contraseña debe ser texto');
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error('La contraseña es demasiado corta');
  if (password.length > MAX_PASSWORD_LENGTH) throw new Error('La contraseña es demasiado larga');
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new Error('La contraseña supera el límite UTF-8 permitido');
  }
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
  validatePassword,
  hashPassword,
  comparePassword,
};
