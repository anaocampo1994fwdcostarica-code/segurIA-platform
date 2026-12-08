// Contexto por petición (RF-25): correlación generada por el servidor y petición en curso, para
// que los servicios registren auditoría sin recibir `req` como parámetro.
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');

const storage = new AsyncLocalStorage();

/** Middleware: la correlación NUNCA se toma del cliente. */
function requestContext(req, res, next) {
  const correlationId = randomUUID();
  res.set('X-Request-Id', correlationId);
  storage.run({ correlationId, req }, next);
}

const current = () => storage.getStore() ?? null;

module.exports = { current, requestContext };
