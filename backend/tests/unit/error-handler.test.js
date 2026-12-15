// Manejador central de errores: formato { error, message, detalles? } y sin datos internos.
let AppError;

function createRes({ headersSent = false } = {}) {
  const res = { headersSent };
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

const req = { method: 'POST', path: '/api/x' };

function loadHandler(nodeEnv) {
  let handler;
  jest.isolateModules(() => {
    jest.doMock('../../src/config/env', () => ({ NODE_ENV: nodeEnv }));
    handler = require('../../src/middlewares/error-handler');
    // Misma instancia de la clase que usa el manejador (registro de módulos aislado).
    AppError = require('../../src/shared/errors/AppError');
  });
  return handler;
}

describe('error-handler', () => {
  let errorHandler;
  let consoleError;

  beforeEach(() => {
    errorHandler = loadHandler('development');
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  test.each(['42703', '42P01'])(
    'columna o tabla inexistente (%s) responde 503 MIGRATION_PENDING sin datos internos',
    (code) => {
      const res = createRes();
      const err = Object.assign(new Error('column "display_name" does not exist'), { original: { code } });
      errorHandler(err, req, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(503);
      const body = res.json.mock.calls[0][0];
      expect(body.error).toBe('MIGRATION_PENDING');
      expect(JSON.stringify(body)).not.toMatch(/display_name|SELECT/i);
      expect(JSON.stringify(consoleError.mock.calls)).not.toMatch(/display_name/);
    },
  );

  test('si la respuesta ya empezó, delega en next', () => {
    const res = createRes({ headersSent: true });
    const next = jest.fn();
    const err = new Error('x');
    errorHandler(err, req, res, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });

  test('AppError con detalles', () => {
    const res = createRes();
    const detalles = [{ campo: 'name', mensaje: 'Requerido' }];
    errorHandler(new AppError(422, 'VALIDATION_ERROR', 'Datos inválidos', detalles), req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({ error: 'VALIDATION_ERROR', message: 'Datos inválidos', detalles });
  });

  test('AppError sin detalles no incluye la propiedad', () => {
    const res = createRes();
    errorHandler(new AppError(404, 'NOT_FOUND', 'No existe'), req, res, jest.fn());
    expect(res.json).toHaveBeenCalledWith({ error: 'NOT_FOUND', message: 'No existe' });
  });

  test.each([
    ['entity.parse.failed', 400, 'INVALID_JSON'],
    ['entity.too.large', 413, 'PAYLOAD_TOO_LARGE'],
  ])('error de body-parser %s → %i', (type, status, code) => {
    const res = createRes();
    errorHandler(Object.assign(new Error('x'), { type }), req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: code }));
  });

  test('otro 4xx expuesto → mensaje genérico con su status', () => {
    const res = createRes();
    errorHandler(Object.assign(new Error('charset raro'), { status: 415, expose: true }), req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(415);
    expect(res.json).toHaveBeenCalledWith({ error: 'BAD_REQUEST', message: 'Petición inválida' });
  });

  test('un 4xx NO expuesto se trata como error interno', () => {
    const res = createRes();
    errorHandler(Object.assign(new Error('x'), { status: 400, expose: false }), req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(500);
  });

  test('error inesperado → 500 genérico, sin stack ni mensaje interno', () => {
    const res = createRes();
    errorHandler(new Error('contraseña=secreta en SQL'), req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body).toEqual({ error: 'INTERNAL_ERROR', message: 'Error interno del servidor' });
    expect(JSON.stringify(body)).not.toMatch(/secreta|stack/);
  });

  test('valor lanzado que no es un Error → 500', () => {
    const res = createRes();
    errorHandler(undefined, req, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(500);
  });

  test('en producción solo se registra el tipo de error (no el mensaje)', () => {
    const prodHandler = loadHandler('production');
    const res = createRes();
    prodHandler(new TypeError('dato personal: cédula 1-1111-1111'), req, res, jest.fn());
    const logged = consoleError.mock.calls.flat().join(' ');
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain('cédula');
  });

  test('en producción, un valor sin nombre se registra como Error', () => {
    const prodHandler = loadHandler('production');
    prodHandler(null, req, createRes(), jest.fn());
    expect(consoleError.mock.calls.flat().join(' ')).toContain(': Error');
  });
});
