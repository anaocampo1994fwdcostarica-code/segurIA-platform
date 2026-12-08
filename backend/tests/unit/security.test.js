const express = require('express');
const request = require('supertest');
const { createSecurityMiddleware } = require('../../src/middlewares/security');

function buildSecurityApp() {
  const app = express();
  const { helmetMiddleware, corsMiddleware, limiter } = createSecurityMiddleware();
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(limiter);
  app.get('/probe', (req, res) => res.json({ ok: true }));
  return app;
}

describe('fundamentos de seguridad HTTP', () => {
  test('Helmet agrega headers de seguridad', async () => {
    const response = await request(buildSecurityApp()).get('/probe');
    expect(response.status).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  test('CORS permite el origen explícito de desarrollo', async () => {
    const response = await request(buildSecurityApp()).get('/probe').set('Origin', 'http://localhost:5173');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  test('CORS conserva compatibilidad explícita con el loopback IPv4', async () => {
    const response = await request(buildSecurityApp()).get('/probe').set('Origin', 'http://127.0.0.1:5173');
    expect(response.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5173');
  });

  test('CORS no devuelve autorización para un origen ajeno', async () => {
    const response = await request(buildSecurityApp()).get('/probe').set('Origin', 'https://evil.example');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('un origen ajeno recibe 403 explícito, no un error interno', async () => {
    const app = buildSecurityApp();
    app.use(require('../../src/middlewares/error-handler'));
    const response = await request(app).get('/probe').set('Origin', 'https://evil.example');
    expect(response.status).toBe(403);
    expect(response.body.error).toBe('ORIGIN_NOT_ALLOWED');
  });

  test('rate limit responde 429 al superar el límite configurado', async () => {
    const app = buildSecurityApp();
    for (let index = 0; index < 100; index += 1) await request(app).get('/probe');
    const response = await request(app).get('/probe');
    expect(response.status).toBe(429);
    expect(response.body).toEqual({ error: 'RATE_LIMITED', message: 'Demasiadas solicitudes' });
  });
});
