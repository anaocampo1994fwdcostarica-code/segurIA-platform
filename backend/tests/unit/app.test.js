// Aplicación HTTP completa SIN PostgreSQL: la comprobación de la base está simulada.
jest.mock('../../src/database/readiness', () => ({ isDatabaseReady: jest.fn() }));

const request = require('supertest');
const app = require('../../src/app');
const { isDatabaseReady } = require('../../src/database/readiness');

describe('GET /api/health', () => {
  test('200 sin consultar la base de datos', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(isDatabaseReady).not.toHaveBeenCalled();
  });

  test('no revela la tecnología del servidor (sin X-Powered-By)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('GET /api/ready', () => {
  test('200 cuando la base responde', async () => {
    isDatabaseReady.mockResolvedValue(true);
    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready', database: 'ok' });
  });

  test('503 cuando la base no responde, sin detalles internos', async () => {
    isDatabaseReady.mockResolvedValue(false);
    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'not_ready', database: 'unavailable' });
  });
});

describe('rutas inexistentes', () => {
  test('404 con el formato de la API', async () => {
    const res = await request(app).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'Ruta no encontrada' });
  });
});

describe('cuerpo de la petición', () => {
  test('JSON malformado → 400', async () => {
    const res = await request(app).post('/api/x').set('Content-Type', 'application/json').send('{"a":');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_JSON');
  });

  test('cuerpo mayor de 100 kb → 413', async () => {
    const big = JSON.stringify({ data: 'x'.repeat(101 * 1024) });
    const res = await request(app).post('/api/x').set('Content-Type', 'application/json').send(big);
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('PAYLOAD_TOO_LARGE');
  });

  test('JSON válido llega a las rutas (aquí, 404 porque no hay ruta POST)', async () => {
    const res = await request(app).post('/api/x').send({ a: 1 });
    expect(res.status).toBe(404);
  });

  test('tipo +json válido es aceptado', async () => {
    const res = await request(app).post('/api/x').set('Content-Type', 'application/problem+json').send('{"a":1}');
    expect(res.status).toBe(404);
  });

  test('tipo +json con JSON inválido también se analiza → 400', async () => {
    const res = await request(app).post('/api/x').set('Content-Type', 'application/merge-patch+json').send('{');
    expect(res.status).toBe(400);
  });
});

describe('415: el contrato exige JSON en peticiones con cuerpo', () => {
  test('texto plano → 415', async () => {
    const res = await request(app).post('/api/x').set('Content-Type', 'text/plain').send('hola');
    expect(res.status).toBe(415);
    expect(res.body).toEqual({
      error: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'El cuerpo de la petición debe enviarse como application/json',
    });
  });

  test('formulario urlencoded → 415', async () => {
    const res = await request(app).put('/api/x').type('form').send('a=1');
    expect(res.status).toBe(415);
  });

  test('multipart (aún no admitido) → 415', async () => {
    const res = await request(app).post('/api/x').attach('archivo', Buffer.from('%PDF-1.4'), 'poliza.pdf');
    expect(res.status).toBe(415);
  });

  test('POST sin cuerpo y sin Content-Type NO se rechaza', async () => {
    const res = await request(app).post('/api/x');
    expect(res.status).toBe(404);
  });

  test('DELETE con Content-Length: 0 y sin Content-Type NO se rechaza', async () => {
    const res = await request(app).delete('/api/x').set('Content-Length', '0');
    expect(res.status).toBe(404);
  });

  test.each(['get', 'head', 'options'])('%s sin Content-Type NO se rechaza', async (method) => {
    const res = await request(app)[method]('/api/health');
    expect(res.status).not.toBe(415);
  });
});
