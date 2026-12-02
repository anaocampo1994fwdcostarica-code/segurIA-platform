const original = { ...process.env };
function load(values) {
  process.env = { ...original, ...values };
  let env;
  jest.isolateModules(() => {
    env = require('../../src/config/env');
  });
  return env;
}
test('modo Resend requiere clave y acepta una configuración explícita', () => {
  const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('exit');
  });
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: undefined })).toThrow('exit');
  expect(log.mock.calls.flat().join(' ')).toContain('RESEND_API_KEY');
  process.env = { ...original };
  expect(load({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'synthetic-key' }).EMAIL_PROVIDER).toBe('resend');
  exit.mockRestore();
  log.mockRestore();
  process.env = original;
});
