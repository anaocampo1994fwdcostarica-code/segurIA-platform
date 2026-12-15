// Utilidades comunes de los manejadores (ADR 0034). Un manejador adapta un trabajo al servicio de
// agente que ya existe; no duplica la lógica del agente ni lee el PDF de nuevo.
const interactions = require('../../interaction.service');
const { resultStatus, systemContext } = require('../job-context');

/** Respuesta determinista (sin llamar al modelo): queda en el historial como «sin llamada». */
function recordNoCall(ctx, { agent, policyId, policyVersionId, result, status = 'answered' }) {
  return interactions.record(ctx, {
    agent,
    policyId,
    policyVersionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    status,
    result,
  });
}

/** Fallo del proveedor tras calcular lo determinista: se conserva el cálculo, sin explicación. */
function recordDegraded(ctx, { agent, policyId, policyVersionId, errorCode, result }) {
  return interactions.record(ctx, {
    agent,
    policyId,
    policyVersionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    status: 'provider_error',
    errorCode,
    result,
  });
}

/** Un conjunto de entradas pequeñas y estables para la huella: sin texto del titular. */
const dateKey = (value) => (value ? new Date(value).toISOString() : null);

module.exports = { dateKey, recordDegraded, recordNoCall, resultStatus, systemContext };
