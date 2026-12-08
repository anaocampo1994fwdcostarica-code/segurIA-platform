const { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const AppError = require('../errors/AppError');

function keyFromEnvironment(name, env = process.env) {
  const value = env[name];
  if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value))
    throw new AppError(503, 'POLICY_CRYPTO_UNAVAILABLE', 'El cifrado de pólizas no está configurado');
  const key = Buffer.from(value, 'base64url');
  if (key.length !== 32)
    throw new AppError(503, 'POLICY_CRYPTO_UNAVAILABLE', 'El cifrado de pólizas no está configurado');
  return key;
}

function normalizePolicyNumber(value) {
  const normalized = String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLocaleUpperCase('en-US');
  if (
    normalized.length < 3 ||
    normalized.length > 100 ||
    [...normalized].some((character) => {
      const code = character.codePointAt(0);
      return code < 32 || code === 127;
    })
  ) {
    throw new AppError(400, 'INVALID_POLICY_NUMBER', 'El número de póliza no es válido');
  }
  return normalized;
}

function encryptPolicyNumber(value, env = process.env) {
  const normalized = normalizePolicyNumber(value);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFromEnvironment('POLICY_NUMBER_ENCRYPTION_KEY', env), iv);
  const ciphertext = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const hash = createHmac('sha256', keyFromEnvironment('POLICY_NUMBER_HMAC_KEY', env))
    .update(normalized, 'utf8')
    .digest('hex');
  return {
    encrypted: [
      'v1',
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      ciphertext.toString('base64url'),
    ].join('.'),
    hash,
  };
}

function decryptPolicyNumber(value, env = process.env) {
  try {
    const [version, encodedIv, encodedTag, encodedCiphertext, extra] = String(value).split('.');
    if (version !== 'v1' || !encodedIv || !encodedTag || !encodedCiphertext || extra) throw new Error('format');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      keyFromEnvironment('POLICY_NUMBER_ENCRYPTION_KEY', env),
      Buffer.from(encodedIv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encodedCiphertext, 'base64url')), decipher.final()]).toString(
      'utf8',
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(500, 'POLICY_DATA_UNAVAILABLE', 'No se pudo leer la información de la póliza');
  }
}

function comparePolicyNumber(value, expectedHash, env = process.env) {
  const actual = Buffer.from(encryptPolicyNumber(value, env).hash, 'hex');
  const expected = Buffer.from(expectedHash ?? '', 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

module.exports = { comparePolicyNumber, decryptPolicyNumber, encryptPolicyNumber, normalizePolicyNumber };
