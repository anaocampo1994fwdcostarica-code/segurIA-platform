// Utilidades sin dependencias pesadas, compartidas por el servicio y los manejadores.
const { randomUUID } = require('node:crypto');
const { buildAccessContext } = require('../../../shared/access/access-context');

/** Contexto del titular para un trabajo que se ejecuta fuera de su solicitud (siempre rol asegurado). */
const systemContext = (userId) => buildAccessContext({ userId, sessionId: randomUUID(), role: 'insured' });

/** Estado del índice de resultados a partir de la respuesta del servicio de agente. */
function resultStatus(out) {
  if (out.status === 'provider_error') return 'provider_error';
  if (out.mode === 'none') return 'no_call';
  return out.status === 'answered' ? 'answered' : 'insufficient_info';
}

module.exports = { resultStatus, systemContext };
