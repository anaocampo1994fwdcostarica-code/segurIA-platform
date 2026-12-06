// Traduce la indisponibilidad de PostgreSQL (conexión/tiempo agotado) a 503 SERVICE_UNAVAILABLE.
// Compartido por los módulos para mantener el mismo contrato de errores sin depender entre sí.
const { ConnectionError, TimeoutError } = require('sequelize');
const AppError = require('../errors/AppError');

function isDatabaseUnavailable(error) {
  return error instanceof ConnectionError || error instanceof TimeoutError;
}

function serviceUnavailable() {
  return new AppError(503, 'SERVICE_UNAVAILABLE', 'Servicio no disponible temporalmente');
}

async function guardDatabase(operation) {
  try {
    return await operation();
  } catch (error) {
    if (isDatabaseUnavailable(error)) throw serviceUnavailable();
    throw error;
  }
}

module.exports = { guardDatabase, isDatabaseUnavailable, serviceUnavailable };
