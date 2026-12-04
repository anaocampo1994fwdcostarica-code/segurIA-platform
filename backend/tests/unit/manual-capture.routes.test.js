const express = require('express');
const request = require('supertest');

const operatorKey = 'A'.repeat(43);
const manualEnv = {
  MANUAL_CAPTURE_ENABLED: true,
  MANUAL_CAPTURE_OPERATOR_KEY: operatorKey,
  MANUAL_CAPTURE_RECIPIENTS: 'valeria.solis@example.test',
  MANUAL_CAPTURE_TTL_MS: 900000,
  MANUAL_CAPTURE_MAX_ITEMS: 10,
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

const capture = require('../../src/modules/notifications/manual-capture.service');
const router = require('../../src/modules/notifications/manual-capture.routes');
const { isManualCaptureRuntimeAuthorized } = require('../../src/config/manual-runtime-context');

function createApp() {
  const app = express();
  app.use('/__manual/capture', router);
  return app;
}

describe('manual capture route', () => {
  afterEach(() => capture.clearCaptures());

  test('consume solo con credencial del operador y no almacena en caché', async () => {
    capture.captureVerification({
      to: 'valeria.solis@example.test',
      token: 'a'.repeat(43),
      expiresAt: new Date(Date.now() + 60_000),
    });
    const response = await request(createApp())
      .post('/__manual/capture/verification')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' });
    expect(response.status).toBe(200);
    expect(response.body.verificationUrl).toContain('#token=');
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.headers.pragma).toBe('no-cache');
  });

  test('rechaza credencial inválida y solicitudes cross-origin', async () => {
    const app = createApp();
    await request(app)
      .post('/__manual/capture/verification')
      .set('Authorization', `Bearer ${'B'.repeat(43)}`)
      .send({ recipient: 'valeria.solis@example.test' })
      .expect(401);
    await request(app)
      .post('/__manual/capture/verification')
      .set('Origin', 'http://127.0.0.1:5174')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' })
      .expect(403);
  });

  test('no revela si el destinatario no tiene una captura', async () => {
    const response = await request(createApp())
      .post('/__manual/capture/verification')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'MANUAL_CAPTURE_NOT_AVAILABLE' });
  });

  test('agota el límite del operador y responde 429', async () => {
    const app = createApp();
    const responses = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      responses.push(
        await request(app)
          .post('/__manual/capture/verification')
          .set('Authorization', `Bearer ${operatorKey}`)
          .send({ recipient: 'valeria.solis@example.test' }),
      );
    }
    expect(responses.some(({ status }) => status === 429)).toBe(true);
    expect(responses.at(-1).body).toEqual({ error: 'MANUAL_CAPTURE_RATE_LIMITED' });
  });

  test('rechaza el contexto manual no autorizado sin exponer información de captura', async () => {
    isManualCaptureRuntimeAuthorized.mockReturnValue(false);
    const response = await request(createApp())
      .post('/__manual/capture/verification')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'NOT_FOUND' });
  });

  test('recuperación: ruta separada, exige operador y es de un solo uso', async () => {
    isManualCaptureRuntimeAuthorized.mockReturnValue(true);
    // Router y almacén nuevos: el limitador del operador no arrastra el conteo de otras pruebas.
    let freshCapture;
    let freshRouter;
    jest.isolateModules(() => {
      freshCapture = require('../../src/modules/notifications/manual-capture.service');
      freshRouter = require('../../src/modules/notifications/manual-capture.routes');
    });
    const app = express();
    app.use('/__manual/capture', freshRouter);
    freshCapture.capturePasswordReset({
      to: 'valeria.solis@example.test',
      token: 'r'.repeat(43),
      expiresAt: new Date(Date.now() + 60_000),
      issuedAt: new Date(),
    });
    await request(app)
      .post('/__manual/capture/password-reset')
      .send({ recipient: 'valeria.solis@example.test' })
      .expect(401);
    const verification = await request(app)
      .post('/__manual/capture/verification')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' });
    expect(verification.status).toBe(404);
    const response = await request(app)
      .post('/__manual/capture/password-reset')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' });
    expect(response.status).toBe(200);
    expect(response.body.resetUrl).toContain('/restablecer-contrasena#token=');
    await request(app)
      .post('/__manual/capture/password-reset')
      .set('Authorization', `Bearer ${operatorKey}`)
      .send({ recipient: 'valeria.solis@example.test' })
      .expect(404);
  });
});
