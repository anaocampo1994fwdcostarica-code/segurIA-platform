function loadService(config) {
  let service;
  jest.resetModules();
  jest.doMock('../../src/config/env', () => config);
  jest.isolateModules(() => {
    service = require('../../src/modules/notifications/notifications.service');
  });
  return service;
}
const base = {
  EMAIL_PROVIDER: 'disabled',
  APP_PUBLIC_URL: 'http://localhost:5173',
  EMAIL_VERIFICATION_TTL_MINUTES: 1440,
  EMAIL_REQUEST_TIMEOUT_MS: 1000,
};
test('plantilla escapa valores y modo deshabilitado no usa red', async () => {
  const service = loadService(base);
  expect(service.escapeHtml('<x>')).toBe('&lt;x&gt;');
  const message = service.verificationMessage({ token: 'a'.repeat(43) });
  expect(message.html).toContain('SegurIA');
  expect(message.text).toContain('#token=');
  await expect(
    service.sendVerificationEmail({ to: 'x@example.test', token: 'a'.repeat(43), userId: 'u' }),
  ).resolves.toMatchObject({ disabled: true });
});
test('adaptador Resend usa Bearer e Idempotency-Key sin red real', async () => {
  const fetch = jest.fn().mockResolvedValue({ ok: true, status: 202 });
  global.fetch = fetch;
  const service = loadService({
    ...base,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic',
    EMAIL_TEST_RECIPIENT: 'x@example.test',
    EMAIL_FROM: 'SegurIA <no-reply@example.test>',
    APP_PUBLIC_URL: 'https://seguria.example',
  });
  await expect(
    service.sendVerificationEmail({ to: 'x@example.test', token: 'b'.repeat(43), userId: 'u' }),
  ).resolves.toEqual({ accepted: true });
  expect(fetch).toHaveBeenCalledWith(
    'https://api.resend.com/emails',
    expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: 'Bearer synthetic',
        'Idempotency-Key': expect.stringContaining('verify/u/'),
      }),
    }),
  );
  delete global.fetch;
});
test('adaptador Resend distingue rechazo HTTP y error de red sin registrar cuerpos', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401 });
  let service = loadService({
    ...base,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic',
    EMAIL_TEST_RECIPIENT: 'x@example.test',
    EMAIL_FROM: 'SegurIA <no-reply@example.test>',
    APP_PUBLIC_URL: 'https://seguria.example',
  });
  await expect(
    service.sendVerificationEmail({ to: 'x@example.test', token: 'c'.repeat(43), userId: 'u' }),
  ).rejects.toThrow('401');
  global.fetch = jest.fn().mockRejectedValue(new Error('network timeout secret-token'));
  service = loadService({
    ...base,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic',
    EMAIL_TEST_RECIPIENT: 'x@example.test',
    EMAIL_FROM: 'SegurIA <no-reply@example.test>',
    APP_PUBLIC_URL: 'https://seguria.example',
  });
  await expect(
    service.sendVerificationEmail({ to: 'x@example.test', token: 'd'.repeat(43), userId: 'u' }),
  ).rejects.toThrow('network timeout');
  delete global.fetch;
});
test('bloquea destinatarios no autorizados sin llamar a Resend', async () => {
  const fetch = jest.fn();
  global.fetch = fetch;
  const service = loadService({
    ...base,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic',
    EMAIL_TEST_RECIPIENT: 'allowed@example.test',
  });
  await expect(
    service.sendVerificationEmail({ to: 'other@example.test', token: 'a'.repeat(43), userId: 'u' }),
  ).resolves.toEqual({
    accepted: false,
    blocked: true,
  });
  expect(fetch).not.toHaveBeenCalled();
  delete global.fetch;
});
