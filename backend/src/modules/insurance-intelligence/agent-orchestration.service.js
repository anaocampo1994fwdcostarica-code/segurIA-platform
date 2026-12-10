// Servicio público de insurance-intelligence para el ciclo de vida de los trabajos de agentes
// (ADR 0034): lo usan el consentimiento (revocación) y la baja de cuenta. La orquestación vive en
// ./orchestration; otros módulos solo pueden importar servicios de este nivel (límites de módulo).
const jobs = require('./orchestration/agent-jobs.service');

module.exports = {
  /** Revocación de consentimiento: cancela los trabajos en cola del titular. */
  cancelForUser: (userId, transaction) => jobs.cancelForUser(userId, transaction),
  /** RF-17: borra los trabajos y resultados de agentes del titular. */
  eraseOwn: (userId, transaction) => jobs.eraseOwn(userId, transaction),
  /** Arranque del servidor: recupera trabajos huérfanos y retoma la cola. */
  bootstrap: () => jobs.bootstrap(),
};
