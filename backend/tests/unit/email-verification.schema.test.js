const { parseResend, parseVerify } = require('../../src/modules/identity-access/email-verification.schema');
test('valida token opaco estricto y correo normalizado', () => {
  expect(parseVerify({ token: 'a'.repeat(43) }).token).toHaveLength(43);
  expect(parseResend({ email: ' PERSONA@EXAMPLE.TEST ' }).email).toBe('persona@example.test');
});
test('rechaza mass assignment y formatos inválidos', () => {
  expect(() => parseVerify({ token: 'bad', user_id: 'x' })).toThrow();
  expect(() => parseResend({ email: 'bad', role: 'admin' })).toThrow();
});
