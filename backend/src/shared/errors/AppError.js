// Error esperado del negocio (operacional): los services lo lanzan
// y el error-handler lo convierte en una respuesta HTTP consistente:
// { error, message, detalles? } (doc FWD 03 §4).
class AppError extends Error {
  constructor(status, code, message, detalles) {
    if (!Number.isInteger(status) || status < 400 || status > 599) {
      throw new TypeError(`AppError: status HTTP inválido (${status})`);
    }
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.detalles = detalles;
  }
}

module.exports = AppError;
