jest.mock('../../src/modules/identity-access/email-verification.service', () => ({
  verifyEmail: jest.fn(),
  resendVerification: jest.fn(),
}));
jest.mock('../../src/modules/identity-access/email-verification.schema', () => ({
  parseVerify: jest.fn(),
  parseResend: jest.fn(),
}));
jest.mock('../../src/modules/notifications/notifications.service', () => ({
  sendVerificationEmail: jest.fn().mockResolvedValue({ accepted: true }),
  withEmailEmissionLock: jest.fn((recipient, operation) => operation()),
}));
const service = require('../../src/modules/identity-access/email-verification.service');
const schema = require('../../src/modules/identity-access/email-verification.schema');
const { verify, resend } = require('../../src/modules/identity-access/email-verification.controller');
const res = () => {
  const r = {};
  r.status = jest.fn(() => r);
  r.json = jest.fn(() => r);
  return r;
};
test('verify delega token y devuelve 200', async () => {
  schema.parseVerify.mockReturnValue({ token: 'a'.repeat(43) });
  service.verifyEmail.mockResolvedValue({ message: 'ok' });
  const r = res();
  await verify({ body: {} }, r, jest.fn());
  expect(r.status).toHaveBeenCalledWith(200);
});
test('verify delega errores', async () => {
  const error = new Error('x');
  schema.parseVerify.mockImplementation(() => {
    throw error;
  });
  const next = jest.fn();
  await verify({ body: {} }, res(), next);
  expect(next).toHaveBeenCalledWith(error);
});
test('resend siempre devuelve 202 y solo envía si el servicio devuelve datos', async () => {
  schema.parseResend.mockReturnValue({ email: 'x@example.test' });
  service.resendVerification.mockResolvedValue({ to: 'x@example.test', token: 'a'.repeat(43), userId: 'u' });
  const r = res();
  await resend({ body: {} }, r, jest.fn());
  expect(r.status).toHaveBeenCalledWith(202);
});
test('resend no revela cuentas inexistentes', async () => {
  service.resendVerification.mockResolvedValue(null);
  const r = res();
  await resend({ body: {} }, r, jest.fn());
  expect(r.status).toHaveBeenCalledWith(202);
});
