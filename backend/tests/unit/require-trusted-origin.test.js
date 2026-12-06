const express = require('express');
const request = require('supertest');
const errorHandler = require('../../src/middlewares/error-handler');
const requireTrustedOrigin = require('../../src/middlewares/require-trusted-origin');

const ORIGIN = 'http://localhost:5173';
function app(options) {
  const server = express();
  server.post('/probe', requireTrustedOrigin(options), (req, res) => res.status(204).end());
  server.use(errorHandler);
  return server;
}

describe('requireTrustedOrigin', () => {
  test('admite el origen exacto permitido con Sec-Fetch-Site same-origin', async () => {
    await request(app({ allowedOrigins: [ORIGIN] }))
      .post('/probe')
      .set('Origin', ORIGIN)
      .set('Sec-Fetch-Site', 'same-origin')
      .expect(204);
  });

  test.each([
    ['origen ajeno', 'https://evil.example', undefined],
    ['Origin null', 'null', undefined],
    ['variante con barra final', `${ORIGIN}/`, undefined],
    ['Sec-Fetch-Site cross-site', ORIGIN, 'cross-site'],
    ['Sec-Fetch-Site same-site', ORIGIN, 'same-site'],
  ])('rechaza %s con 403', async (_, origin, fetchSite) => {
    const call = request(app({ allowedOrigins: [ORIGIN] }))
      .post('/probe')
      .set('Origin', origin);
    if (fetchSite) call.set('Sec-Fetch-Site', fetchSite);
    const response = await call.expect(403);
    expect(response.body).toEqual({ error: 'ORIGIN_NOT_ALLOWED', message: 'Origen de la solicitud no permitido' });
  });

  test('sin Origin: se admite solo si la operación no lo exige', async () => {
    await request(app()).post('/probe').expect(204);
    await request(app({ requireOrigin: true }))
      .post('/probe')
      .expect(403);
  });
});
