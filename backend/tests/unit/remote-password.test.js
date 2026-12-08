// Política de contraseñas de los roles remotos de demo (ADR 0020). Valores sintéticos.
const crypto = require('node:crypto');
const { checkDistinctPasswords, checkRemotePassword } = require('../../src/config/remote-password');

describe('checkRemotePassword', () => {
  test('acepta el formato del comando CSPRNG (32 bytes → Base64URL sin relleno, 43 caracteres)', () => {
    for (let i = 0; i < 50; i += 1) {
      const value = crypto.randomBytes(32).toString('base64url');
      expect(value).toHaveLength(43);
      expect(checkRemotePassword(value, 'DB_APP_PASSWORD')).toEqual([]);
    }
  });

  test.each([
    ['vacía', ''],
    ['no cadena', undefined],
    ['corta', 'Ab3_xY9-kL'],
    ['31 caracteres', 'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaU'],
    ['con relleno', 'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaUe6NqKtVb1oX='],
    ['Base64 estándar (+/)', 'Q7vR2kLm9xTnB4wZ+cYhD8sJf/3pGaUe6NqKtVb1oXi'],
    ['repetición trivial', 'a'.repeat(43)],
    ['patrón corto repetido', 'aB3'.repeat(15)],
    ['sin mayúsculas', 'q7vr2klm9xtnb4wz_cyhd8sjf-3pgaue6nqktvb1oxi'],
    ['más de 128', 'Q7vR2kLm9xTnB4wZ'.repeat(9)],
  ])('rechaza %s sin mostrar el valor', (_name, value) => {
    const problems = checkRemotePassword(value, 'DB_MIGRATOR_PASSWORD');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^DB_MIGRATOR_PASSWORD/);
    if (value) expect(problems[0]).not.toContain(value);
  });
});

describe('checkDistinctPasswords', () => {
  const pw = 'Q7vR2kLm9xTnB4wZ_cYhD8sJf-3pGaUe6NqKtVb1oXi';
  test('iguales → rechazo sin valor', () => {
    const problems = checkDistinctPasswords(pw, pw);
    expect(problems[0]).toMatch(/distintas/);
    expect(problems[0]).not.toContain(pw);
  });
  test('distintas o una ausente → sin problema', () => {
    expect(checkDistinctPasswords(pw, `${pw}x`)).toEqual([]);
    expect(checkDistinctPasswords(undefined, pw)).toEqual([]);
    expect(checkDistinctPasswords(pw, undefined)).toEqual([]);
  });
});
