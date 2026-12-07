// Middleware 415 aislado: casos límite del contrato JSON (decisión D1).
const express = require('express');
const request = require('supertest');
const requireJsonBody = require('../../src/middlewares/require-json-body');

function buildApp(options) {
  const app = express();
  app.use(requireJsonBody(options));
  app.use(express.json({ type: ['application/json', 'application/*+json'] }));
  app.all('/eco', (req, res) => res.status(200).json({ recibido: req.body ?? null }));
  return app;
}

describe('requireJsonBody', () => {
  const app = buildApp();

  test('JSON con charset explícito es aceptado y analizado', async () => {
    const res = await request(app).post('/eco').set('Content-Type', 'application/json; charset=utf-8').send('{"a":1}');
    expect(res.status).toBe(200);
    expect(res.body.recibido).toEqual({ a: 1 });
  });

  test('application/vnd.api+json es aceptado y analizado', async () => {
    const res = await request(app).patch('/eco').set('Content-Type', 'application/vnd.api+json').send('{"b":2}');
    expect(res.status).toBe(200);
    expect(res.body.recibido).toEqual({ b: 2 });
  });

  test('cuerpo sin Content-Type → 415', async () => {
    const res = await request(app).post('/eco').set('Content-Type', '').send(Buffer.from('{"a":1}'));
    expect(res.status).toBe(415);
  });

  test('cuerpo con Transfer-Encoding (sin Content-Length) y tipo incorrecto → 415', () => {
    const req = { method: 'POST', headers: { 'transfer-encoding': 'chunked' }, is: jest.fn(() => false) };
    const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
    const next = jest.fn();
    requireJsonBody()(req, res, next);
    expect(res.status).toHaveBeenCalledWith(415);
    expect(next).not.toHaveBeenCalled();
  });

  test('admite tipos configurados (p. ej. una ruta multipart futura)', async () => {
    const custom = buildApp({ types: ['multipart/form-data'] });
    const res = await request(custom).post('/eco').attach('archivo', Buffer.from('x'), 'a.txt');
    expect(res.status).toBe(200);
  });

  test('multipart solo pasa por el allowlist explícito de rutas protegidas', async () => {
    const scoped = express();
    scoped.use(requireJsonBody({ allowMultipart: (req) => req.method === 'POST' && req.path === '/api/policies' }));
    scoped.use(express.json());
    scoped.post('/api/policies', (req, res) => res.sendStatus(204));
    scoped.post('/api/other', (req, res) => res.sendStatus(204));
    expect((await request(scoped).post('/api/policies').attach('file', Buffer.from('%PDF-'), 'test.pdf')).status).toBe(
      204,
    );
    expect((await request(scoped).post('/api/other').attach('file', Buffer.from('%PDF-'), 'test.pdf')).status).toBe(
      415,
    );
  });
});
