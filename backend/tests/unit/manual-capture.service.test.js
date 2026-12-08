const manualEnv = {
  MANUAL_CAPTURE_ENABLED: true,
  MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
  MANUAL_CAPTURE_TTL_MS: 900000,
  MANUAL_CAPTURE_MAX_ITEMS: 2,
  EMAIL_VERIFICATION_TTL_MINUTES: 1440,
  APP_ENV: 'manual',
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT: 3001,
  EMAIL_PROVIDER: 'disabled',
  APP_PUBLIC_URL: 'http://127.0.0.1:5174',
};

jest.mock('../../src/config/env', () => manualEnv);
jest.mock('../../src/config/manual-runtime-context', () => ({
  isManualCaptureRuntimeAuthorized: jest.fn(() => true),
}));
jest.mock('../../src/modules/identity-access/email-verification.service', () => ({
  consumeCapturedVerification: jest.fn().mockResolvedValue(true),
}));
jest.mock('../../src/modules/identity-access/password-reset.service', () => ({
  isCapturedPasswordResetUsable: jest.fn().mockResolvedValue(true),
}));

const service = require('../../src/modules/notifications/manual-capture.service');
const { consumeCapturedVerification } = require('../../src/modules/identity-access/email-verification.service');

const token = 'a'.repeat(43);
const expiresAt = new Date(Date.now() + 60_000);

describe('manual capture service', () => {
  afterEach(() => service.clearCaptures());

  beforeEach(() => consumeCapturedVerification.mockResolvedValue(true));

  test('captura y consume una sola vez con URL de fragmento', async () => {
    expect(service.captureVerification({ to: 'Valeria.Solis@example.test', token, expiresAt })).toEqual({
      captured: true,
    });
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toEqual({
      verificationUrl: `http://127.0.0.1:5174/verificar-correo#token=${token}`,
    });
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toBeNull();
  });

  test('no restaura una captura consumida por una notificación duplicada', async () => {
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    await service.consumeVerification('valeria.solis@example.test');
    expect(service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt })).toEqual({
      captured: false,
      reason: 'already-consumed',
    });
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toBeNull();
  });

  test('descarta la captura si el token ya fue invalidado en la base', async () => {
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    consumeCapturedVerification.mockResolvedValueOnce(false);
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toBeNull();
    expect(service.snapshotForTests().size).toBe(0);
  });

  test('rechaza destinatarios ajenos y tokens con formato inválido', () => {
    expect(service.captureVerification({ to: 'persona@example.test', token, expiresAt })).toEqual({
      captured: false,
      reason: 'unauthorized',
    });
    expect(service.captureVerification({ to: 'valeria.solis@example.test', token: 'bad', expiresAt })).toEqual({
      captured: false,
      reason: 'unauthorized',
    });
  });

  test('reemplaza la captura anterior e invalida la anterior', async () => {
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    service.captureVerification({ to: 'valeria.solis@example.test', token: 'b'.repeat(43), expiresAt });
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toMatchObject({
      verificationUrl: expect.stringContaining(`token=${'b'.repeat(43)}`),
    });
  });

  test('una recuperación concurrente solo entrega una vez la misma captura', async () => {
    let resolveValidation;
    consumeCapturedVerification.mockReturnValue(
      new Promise((resolve) => {
        resolveValidation = resolve;
      }),
    );
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    const first = service.consumeVerification('valeria.solis@example.test');
    const second = service.consumeVerification('valeria.solis@example.test');
    resolveValidation(true);
    const results = await Promise.all([first, second]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test('si la captura cambia durante la validación, no devuelve ni elimina la nueva', async () => {
    let resolveValidation;
    consumeCapturedVerification.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveValidation = resolve;
      }),
    );
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    const pending = service.consumeVerification('valeria.solis@example.test');
    const newerToken = 'd'.repeat(43);
    service.captureVerification({ to: 'valeria.solis@example.test', token: newerToken, expiresAt });
    resolveValidation(true);
    await expect(pending).resolves.toBeNull();
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toMatchObject({
      verificationUrl: expect.stringContaining(`token=${newerToken}`),
    });
  });

  test('conserva la captura si la validación transaccional falla y permite reintento', async () => {
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    consumeCapturedVerification.mockRejectedValueOnce(new Error('rollback'));
    await expect(service.consumeVerification('valeria.solis@example.test')).rejects.toThrow('rollback');
    expect(service.snapshotForTests().size).toBe(1);
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toMatchObject({
      verificationUrl: expect.stringContaining(`token=${token}`),
    });
  });

  test('respeta capacidad máxima sin desalojar capturas existentes', () => {
    const recipient = 'segunda@example.test';
    manualEnv.MANUAL_CAPTURE_RECIPIENTS = `valeria.solis@example.test,${recipient}`;
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    service.captureVerification({ to: recipient, token: 'b'.repeat(43), expiresAt });
    manualEnv.MANUAL_CAPTURE_RECIPIENTS = `${manualEnv.MANUAL_CAPTURE_RECIPIENTS},tercera@example.test`;
    expect(service.captureVerification({ to: 'tercera@example.test', token: 'c'.repeat(43), expiresAt })).toEqual({
      captured: false,
      reason: 'capacity',
    });
    expect(service.snapshotForTests().size).toBe(2);
  });

  test('expira capturas y limpia memoria al cerrar', async () => {
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt: new Date(Date.now() - 1) });
    await expect(service.consumeVerification('valeria.solis@example.test')).resolves.toBeNull();
    service.captureVerification({ to: 'valeria.solis@example.test', token, expiresAt });
    service.clearCaptures();
    expect(service.snapshotForTests()).toEqual({ size: 0, recipients: [], resetRecipients: [] });
  });

  test('credencial usa comparación de longitud y contenido', () => {
    expect(service.credentialsEqual('secret', 'secret')).toBe(true);
    expect(service.credentialsEqual('secret', 'other')).toBe(false);
    expect(service.credentialsEqual('secret', undefined)).toBe(false);
  });

  describe('recuperación de contraseña', () => {
    const { isCapturedPasswordResetUsable } = require('../../src/modules/identity-access/password-reset.service');
    const issuedAt = new Date();
    const recipient = 'valeria.solis@example.test';
    beforeEach(() => isCapturedPasswordResetUsable.mockResolvedValue(true));

    test('separa los enlaces de verificación y recuperación', async () => {
      service.captureVerification({ to: recipient, token, expiresAt });
      expect(service.capturePasswordReset({ to: recipient, token: 'r'.repeat(43), expiresAt, issuedAt })).toEqual({
        captured: true,
      });
      await expect(service.consumePasswordReset(recipient)).resolves.toEqual({
        resetUrl: `http://127.0.0.1:5174/restablecer-contrasena#token=${'r'.repeat(43)}`,
      });
      await expect(service.consumePasswordReset(recipient)).resolves.toBeNull();
      await expect(service.consumeVerification(recipient)).resolves.toMatchObject({
        verificationUrl: expect.stringContaining('/verificar-correo#token='),
      });
    });

    test('una notificación retrasada no reemplaza un enlace más reciente', async () => {
      const newer = { to: recipient, token: 'n'.repeat(43), expiresAt, issuedAt: new Date(issuedAt.getTime() + 1000) };
      expect(service.capturePasswordReset(newer)).toEqual({ captured: true });
      expect(service.capturePasswordReset({ to: recipient, token: 'o'.repeat(43), expiresAt, issuedAt })).toEqual({
        captured: false,
        reason: 'stale',
      });
      await expect(service.consumePasswordReset(recipient)).resolves.toMatchObject({
        resetUrl: expect.stringContaining('n'.repeat(43)),
      });
    });

    test('descarta el enlace si el token ya no es utilizable en la base', async () => {
      service.capturePasswordReset({ to: recipient, token: 'r'.repeat(43), expiresAt, issuedAt });
      isCapturedPasswordResetUsable.mockResolvedValue(false);
      await expect(service.consumePasswordReset(recipient)).resolves.toBeNull();
      expect(service.snapshotForTests().resetRecipients).toEqual([]);
    });

    test('rechaza destinatarios no autorizados, tokens inválidos, consumidos y vencidos', async () => {
      expect(service.capturePasswordReset({ to: 'otra@example.test', token, expiresAt, issuedAt }).reason).toBe(
        'unauthorized',
      );
      expect(service.capturePasswordReset({ to: recipient, token: 'malo', expiresAt, issuedAt }).reason).toBe(
        'unauthorized',
      );
      expect(
        service.capturePasswordReset({ to: recipient, token, expiresAt: new Date(Date.now() - 1), issuedAt }).reason,
      ).toBe('expired');
      service.capturePasswordReset({ to: recipient, token, expiresAt, issuedAt });
      await service.consumePasswordReset(recipient);
      expect(
        service.capturePasswordReset({ to: recipient, token, expiresAt, issuedAt: new Date(Date.now() + 5000) }).reason,
      ).toBe('already-consumed');
      await expect(service.consumePasswordReset('otra@example.test')).resolves.toBeNull();
    });

    test('no se activa fuera del entorno manual autorizado', () => {
      manualEnv.APP_ENV = 'development';
      try {
        expect(service.capturePasswordReset({ to: recipient, token, expiresAt, issuedAt })).toEqual({
          captured: false,
          reason: 'disabled',
        });
      } finally {
        manualEnv.APP_ENV = 'manual';
      }
    });
  });
});
