jest.mock('../../src/database/readiness', () => ({ isDatabaseReady: jest.fn() }));

const request = require('supertest');
const express = require('express');
const app = require('../../src/app');
const { registerDocumentation } = require('../../src/routes/docs');

describe('rutas de documentación técnica', () => {
  test('GET /api/docs/openapi.json entrega el contrato local', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths).toEqual(expect.objectContaining({ '/api/health': expect.any(Object) }));
  });

  test('GET /api/docs entrega HTML de Swagger UI', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api/docs/');
  });

  test('GET /api/docs/ entrega la interfaz local', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('SegurIA');
  });

  test('los recursos estáticos se sirven localmente', async () => {
    const res = await request(app).get('/api/docs/swagger-ui.css');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/css/);
  });

  test('producción no expone interfaz, contrato ni recursos de Swagger', async () => {
    const productionApp = express();
    registerDocumentation(productionApp, 'production');
    productionApp.use((req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

    for (const path of ['/api/docs', '/api/docs/openapi.json', '/api/docs/swagger-ui.css']) {
      const res = await request(productionApp).get(path);
      expect(res.status).toBe(404);
    }
  });
});
