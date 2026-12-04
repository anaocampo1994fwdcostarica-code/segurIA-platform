function loadService(config) {
  let service;
  jest.resetModules();
  jest.doMock('../../src/config/env', () => config);
  jest.doMock('../../src/config/manual-runtime-context', () => ({
    isManualCaptureRuntimeAuthorized: () => config.MANUAL_CAPTURE_RUNTIME_AUTHORIZED === true,
  }));
  jest.isolateModules(() => {
    service = require('../../src/modules/notifications/notifications.service');
  });
  jest.dontMock('../../src/config/manual-runtime-context');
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
test('modo deshabilitado captura únicamente con activación manual completa', async () => {
  const service = loadService({
    ...base,
    MANUAL_CAPTURE_ENABLED: true,
    MANUAL_CAPTURE_RUNTIME_AUTHORIZED: true,
    MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
    MANUAL_CAPTURE_TTL_MS: 900000,
    MANUAL_CAPTURE_MAX_ITEMS: 10,
    APP_ENV: 'manual',
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: 3001,
    EMAIL_PROVIDER: 'disabled',
    APP_PUBLIC_URL: 'http://127.0.0.1:5174',
  });
  await expect(
    service.sendVerificationEmail({
      to: 'valeria.solis@example.test',
      token: 'a'.repeat(43),
      expiresAt: new Date(Date.now() + 60_000),
      userId: 'u',
    }),
  ).resolves.toMatchObject({ disabled: true, captured: true });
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

test('correo de recuperación: enlace con fragmento, sin captura fuera del entorno manual', async () => {
  const service = loadService(base);
  const message = service.passwordResetMessage({ token: 'r'.repeat(43) });
  expect(message.text).toContain('/restablecer-contrasena#token=');
  expect(message.text).not.toContain('?token=');
  await expect(
    service.sendPasswordResetEmail({ to: 'x@example.test', token: 'r'.repeat(43), expiresAt: new Date(), userId: 'u' }),
  ).resolves.toMatchObject({ disabled: true, captured: false });
});
test('recuperación con Resend solo hacia el destinatario de prueba', async () => {
  const fetch = jest.fn().mockResolvedValue({ ok: true, status: 202 });
  global.fetch = fetch;
  const service = loadService({
    ...base,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'synthetic',
    EMAIL_FROM: 'SegurIA <no-reply@example.test>',
    EMAIL_TEST_RECIPIENT: 'prueba@example.test',
  });
  await expect(
    service.sendPasswordResetEmail({ to: 'otra@example.test', token: 'r'.repeat(43), userId: 'u' }),
  ).resolves.toEqual({ accepted: false, blocked: true });
  await service.sendPasswordResetEmail({ to: 'prueba@example.test', token: 'r'.repeat(43), userId: 'u' });
  expect(fetch.mock.calls[0][1].headers['Idempotency-Key']).toMatch(/^reset\/u\/[0-9a-f]{64}$/);
});
