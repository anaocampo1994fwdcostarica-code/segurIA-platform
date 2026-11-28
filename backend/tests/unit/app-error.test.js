const AppError = require('../../src/shared/errors/AppError');

describe('AppError', () => {
  test('conserva status, código, mensaje y detalles', () => {
    const detalles = [{ campo: 'name', mensaje: 'Requerido' }];
    const err = new AppError(422, 'VALIDATION_ERROR', 'Datos inválidos', detalles);

    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AppError');
    expect(err.status).toBe(422);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.message).toBe('Datos inválidos');
    expect(err.detalles).toBe(detalles);
  });

  test.each([399, 600, 200, 4.5, '404', undefined])('rechaza el status HTTP inválido %p', (status) => {
    expect(() => new AppError(status, 'X', 'x')).toThrow(TypeError);
  });

  test.each([400, 599])('acepta los límites del rango (%p)', (status) => {
    expect(new AppError(status, 'X', 'x').status).toBe(status);
  });
});
