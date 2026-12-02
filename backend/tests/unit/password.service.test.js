const bcrypt = require('bcrypt');
const {
  BCRYPT_ROUNDS,
  MAX_PASSWORD_BYTES,
  hashPassword,
  comparePassword,
  validatePassword,
} = require('../../src/modules/identity-access/password.service');

describe('password service', () => {
  const validPassword = 'Una contraseña sintética 123';

  test('uses bcrypt factor 12 and never returns the plaintext', async () => {
    const hash = await hashPassword(validPassword);
    expect(BCRYPT_ROUNDS).toBe(12);
    expect(hash).not.toContain(validPassword);
    expect(await bcrypt.getRounds(hash)).toBe(12);
    expect(await comparePassword(validPassword, hash)).toBe(true);
    expect(await comparePassword('Otra contraseña sintética', hash)).toBe(false);
  });

  test('enforces character and UTF-8 byte limits', () => {
    expect(() => validatePassword('corta')).toThrow();
    expect(() => validatePassword('a'.repeat(65))).toThrow();
    expect(() => validatePassword('😀'.repeat(19))).toThrow();
    expect(Buffer.byteLength('😀'.repeat(18), 'utf8')).toBe(MAX_PASSWORD_BYTES);
    expect(() => validatePassword('😀'.repeat(18))).not.toThrow();
  });

  test('rejects non-string values without exposing secrets', () => {
    expect(() => validatePassword(null)).toThrow('debe ser texto');
    expect(hashPassword('corta')).rejects.toThrow();
  });
});
