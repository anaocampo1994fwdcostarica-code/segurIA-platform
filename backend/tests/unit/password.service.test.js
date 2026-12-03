const bcrypt = require('bcrypt');
const {
  BCRYPT_ROUNDS,
  MAX_PASSWORD_BYTES,
  hashPassword,
  comparePassword,
  isCommonPassword,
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
    // Límite exacto de 72 bytes con un valor no repetitivo (la repetición pura se rechaza).
    const boundary = `${'😀'.repeat(17)}abcd`;
    expect(Buffer.byteLength(boundary, 'utf8')).toBe(MAX_PASSWORD_BYTES);
    expect(() => validatePassword(boundary)).not.toThrow();
  });

  test.each([
    ['lista local', 'qwertyuiopasdfghjkl'],
    ['lista local sin distinguir mayúsculas', 'PassWord123456789'],
    ['bloque repetido', 'SegurIA2026SegurIA2026'],
    ['un solo carácter', 'a'.repeat(20)],
  ])('rechaza contraseñas comunes o repetitivas (%s)', (_, value) => {
    expect(isCommonPassword(value)).toBe(true);
    expect(() => validatePassword(value)).toThrow('demasiado común');
  });

  test('acepta frases de contraseña largas y no confunde coincidencias parciales', () => {
    expect(isCommonPassword('correct horse battery staple')).toBe(false);
    expect(isCommonPassword('qwertyuiopasdfghjkl!')).toBe(false);
    expect(isCommonPassword(null)).toBe(false);
    expect(() => validatePassword(validPassword)).not.toThrow();
  });

  test('la lista local es válida: minúsculas, sin duplicados y aplicable a la política', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const file = path.join(__dirname, '../../src/modules/identity-access/data/common-passwords.txt');
    const entries = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    expect(entries.length).toBeGreaterThan(0);
    expect(new Set(entries).size).toBe(entries.length);
    for (const entry of entries) {
      expect(entry).toBe(entry.toLowerCase());
      expect(entry.length).toBeGreaterThanOrEqual(15);
      expect(entry).not.toMatch(/@|https?:/);
    }
  });

  test('no rechaza retroactivamente: una contraseña común ya guardada sigue verificándose', async () => {
    const legacyHash = await bcrypt.hash('qwertyuiopasdfghjkl', 4);
    await expect(comparePassword('qwertyuiopasdfghjkl', legacyHash)).resolves.toBe(true);
  });

  test('rejects non-string values without exposing secrets', () => {
    expect(() => validatePassword(null)).toThrow('debe ser texto');
    expect(hashPassword('corta')).rejects.toThrow();
  });
});
