// API pública (ligera) de insurance-intelligence para registrar eventos de negocio en la bandeja de
// salida transaccional (ADR 0034). Los servicios de dominio la llaman DENTRO de su transacción:
// el evento y el cambio se confirman juntos. Separada de agent-events.service.js, que carga toda la
// orquestación, para no crear dependencias circulares con los servicios de dominio.
const outbox = require('./orchestration/outbox');

/** Escribe el evento en la transacción `transaction`. No lanza por IA: solo es un INSERT idempotente. */
const recordEvent = (ctx, event, payload, options) => outbox.record(ctx, event, payload, options);

module.exports = { recordEvent };
