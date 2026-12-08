const crypto = require('node:crypto');
const {
  comparePolicyNumber,
  decryptPolicyNumber,
  encryptPolicyNumber,
  normalizePolicyNumber,
} = require('../../src/shared/crypto/policy-number-crypto');

const keys = {
  POLICY_NUMBER_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64url'),
  POLICY_NUMBER_HMAC_KEY: crypto.randomBytes(32).toString('base64url'),
};

describe('cifrado de número de póliza', () => {
  test('normaliza, cifra con AES-GCM y descifra sin guardar el número en claro', () => {
    const first = encryptPolicyNumber('  ab-123  ', keys);
    const second = encryptPolicyNumber('AB-123', keys);
    expect(first.encrypted).not.toContain('AB-123');
    expect(first.encrypted).not.toBe(second.encrypted);
    expect(first.hash).toBe(second.hash);
    expect(decryptPolicyNumber(first.encrypted, keys)).toBe('AB-123');
    expect(comparePolicyNumber('ab-123', first.hash, keys)).toBe(true);
    expect(comparePolicyNumber('AB-124', first.hash, keys)).toBe(false);
  });

  test.each(['', 'ab', 'a\n123', 'x'.repeat(101)])('rechaza número inválido %j', (value) => {
    expect(() => normalizePolicyNumber(value)).toThrow();
  });

  test('rechaza una etiqueta o una clave ausente y detecta alteraciones', () => {
    const payload = encryptPolicyNumber('POL-123', keys);
    expect(() => decryptPolicyNumber(payload.encrypted.replace(/^v1/, 'v2'), keys)).toThrow();
    try {
      encryptPolicyNumber('POL-123', {});
      throw new Error('expected failure');
    } catch (error) {
      expect(error.code).toBe('POLICY_CRYPTO_UNAVAILABLE');
    }
  });
});
