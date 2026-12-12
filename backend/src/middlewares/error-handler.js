// Único punto de salida de errores (doc FWD 03 §8).
// Formato: { error, message, detalles? }. Nunca stack traces ni datos internos al cliente.
const env = require('../config/env');
const AppError = require('../shared/errors/AppError');

// Errores conocidos que lanza express.json() (body-parser) al leer el cuerpo.
const BODY_PARSER_ERRORS = {
  'entity.parse.failed': {
    status: 400,
    error: 'INVALID_JSON',
    message: 'El cuerpo de la petición no es un JSON válido',
  },
  'entity.too.large': {
    status: 413,
    error: 'PAYLOAD_TOO_LARGE',
    message: 'El cuerpo de la petición es demasiado grande',
  },
};

// eslint-disable-next-line no-unused-vars -- Express identifica este middleware por sus 4 parámetros
function errorHandler(err, req, res, next) {
  // Si la respuesta ya empezó a enviarse, se delega al manejador por defecto de Express.
  if (res.headersSent) return next(err);

  // 1. Errores del negocio lanzados con AppError.
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: err.code,
      message: err.message,
      ...(err.detalles && { detalles: err.detalles }),
    });
  }

  // 2. Errores conocidos al leer el cuerpo (JSON inválido, demasiado grande).
  const bodyError = BODY_PARSER_ERRORS[err?.type];
  if (bodyError) {
    return res.status(bodyError.status).json({ error: bodyError.error, message: bodyError.message });
  }

  // 3. Otros errores del cliente (4xx) marcados como seguros de exponer (p. ej. 415 por codificación).
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 && err.expose) {
    return res.status(err.status).json({ error: 'BAD_REQUEST', message: 'Petición inválida' });
  }

  // 4. Base de datos sin migrar: columna o tabla inexistente (42703/42P01). Se avisa con un 503 claro
  //    en lugar de un 500 anónimo; en el registro solo va el código técnico, nunca la consulta.
  const dbCode = err?.original?.code ?? err?.parent?.code;
  if (dbCode === '42703' || dbCode === '42P01') {
    console.error(`[error] ${req.method} ${req.path}: migración pendiente (${dbCode})`);
    return res.status(503).json({
      error: 'MIGRATION_PENDING',
      message:
        'La base de datos aún no tiene los cambios de esta versión. Aplique las migraciones pendientes y vuelva a intentarlo.',
    });
  }

  // 5. Error inesperado (bug): se registra en el servidor y el cliente recibe un mensaje genérico.
  //    En producción solo se registra el tipo de error: el mensaje podría contener datos sensibles.
  if (env.NODE_ENV === 'production') {
    console.error(`[error] ${req.method} ${req.path}: ${err?.name ?? 'Error'}`);
  } else {
    console.error(err);
  }
  return res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Error interno del servidor' });
}

module.exports = errorHandler;
