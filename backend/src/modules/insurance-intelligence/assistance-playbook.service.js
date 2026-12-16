// Orquesta el triage de emergencias de SeguroChat: clasifica, arma la respuesta determinista y deja
// el registro en AiInteraction (engine assistance-playbook.v1, sin llamada al modelo).
// No consulta cuota, consentimiento ni presupuesto: una emergencia nunca espera a la IA.
const interactions = require('./interaction.service');
const { DISCLAIMER } = require('./answer.service');
const { ENGINE, buildReply, pickVerifiedContact, triage } = require('./assistance-triage');

/** Contacto verificado de la aseguradora de la póliza; sin póliza o ante un fallo, no hay contacto. */
async function verifiedContact(ctx, policyId) {
  if (!policyId) return null;
  try {
    // Carga diferida: evita acoplar el arranque del chat con el módulo de asistencia.
    const assistance = require('../assistance/assistance.service');
    return pickVerifiedContact(await assistance.contactsForPolicy(ctx, policyId));
  } catch {
    // El 911 y los pasos de seguridad no dependen de este dato: se responde «sin número verificado».
    return null;
  }
}

/**
 * @returns {Promise<{ reply: object, interactionId: string } | null>} null si el mensaje no es una
 * emergencia y debe seguir su camino normal.
 */
async function answer(ctx, message, { policyId = null, policyVersionId = null } = {}) {
  const result = triage(message);
  if (!result) return null;
  const contact = result.intent === 'accident_howto' ? await verifiedContact(ctx, policyId) : null;
  const reply = buildReply(result, { contact, disclaimer: DISCLAIMER });
  const interaction = await interactions.record(ctx, {
    agent: 'seguro_chat',
    policyId,
    policyVersionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    status: reply.status,
    result: { engine: ENGINE, intent: result.intent, ...reply },
  });
  return { reply, interactionId: interaction.id };
}

module.exports = { answer };
