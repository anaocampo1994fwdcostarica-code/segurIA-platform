// Bandeja de salida transaccional de eventos de negocio (ADR 0034, corrección de robustez). El
// servicio de dominio escribe el evento EN LA MISMA TRANSACCIÓN que el cambio: o ambos se confirman o
// ninguno. Así un cierre del proceso entre el commit y el encolado no pierde el evento; el
// reconciliador (reconciler.js) convierte lo pendiente en trabajos. Solo ids, evento y huella: nunca
// contenido del titular. Módulo ligero (sin dependencias de orquestación) para evitar ciclos.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');
const { canonicalJson, sha256 } = require('./input-hash');

// Eventos automáticos con sujeto persistente. Los explícitos (el titular espera) no pasan por aquí.
const SUBJECTS = Object.freeze({
  policy_created: 'policy_version',
  policy_version_added: 'policy_version',
  analysis_confirmed: 'policy_version',
  claim_created: 'claim',
  claim_document_attached: 'claim',
  claim_status_changed: 'claim',
});
const OUTBOX_EVENTS = Object.freeze(Object.keys(SUBJECTS));

/** Sujeto del evento a partir de su carga útil: versión de póliza o trámite. */
function subjectOf(event, payload = {}) {
  const subjectType = SUBJECTS[event];
  if (!subjectType) return null;
  const subjectId = subjectType === 'claim' ? payload.claimId : payload.versionId;
  return subjectId ? { subjectType, subjectId, policyId: payload.policyId ?? null } : null;
}

/** Carga útil que espera el manejador, reconstruida desde la fila de la bandeja. */
const payloadOf = (row) =>
  row.subject_type === 'claim' ? { claimId: row.subject_id } : { policyId: row.policy_id, versionId: row.subject_id };

/**
 * Registra el evento en la transacción del llamador. Idempotente por usuario+evento+sujeto+huella.
 * `detail` distingue cambios sucesivos legítimos (p. ej. el nuevo estado del trámite). No hace nada si
 * las activaciones automáticas están desactivadas.
 * @returns {Promise<boolean>} true si se escribió una fila nueva
 */
async function record(ctx, event, payload, { transaction, detail = {} } = {}) {
  if (!env.AGENT_JOBS_ENABLED) return false;
  const subject = subjectOf(event, payload);
  if (!subject) return false;
  const fingerprint = sha256(canonicalJson({ event, ...subject, detail }));
  const rows = await sequelize.query(
    `INSERT INTO agent_events (user_id, event, subject_type, subject_id, policy_id, fingerprint)
     VALUES (:userId, :event, :subjectType, CAST(:subjectId AS uuid), CAST(:policyId AS uuid), :fingerprint)
     ON CONFLICT (user_id, event, subject_type, subject_id, fingerprint) DO NOTHING
     RETURNING id`,
    { replacements: { userId: ctx.userId, event, fingerprint, ...subject }, transaction, type: QueryTypes.SELECT },
  );
  return rows.length > 0;
}

/** El evento ya se convirtió en trabajos por la vía directa: la bandeja deja de reclamarlo. */
async function markProcessed(userId, event, payload) {
  const subject = subjectOf(event, payload);
  if (!subject) return 0;
  const rows = await sequelize.query(
    `UPDATE agent_events SET status = 'processed', processed_at = now(), updated_at = now()
     WHERE user_id = :userId AND event = :event AND subject_type = :subjectType
       AND subject_id = CAST(:subjectId AS uuid) AND status = 'pending' RETURNING id`,
    { replacements: { userId, event, ...subject }, type: QueryTypes.SELECT },
  );
  return rows.length;
}

/** Revocación de consentimiento: lo pendiente deja de poder convertirse en trabajos. */
async function cancelPendingForUser(userId, transaction) {
  const rows = await sequelize.query(
    `UPDATE agent_events SET status = 'cancelled', updated_at = now()
     WHERE user_id = :userId AND status = 'pending' RETURNING id`,
    { replacements: { userId }, transaction, type: QueryTypes.SELECT },
  );
  return rows.length;
}

/** RF-17: baja de cuenta. */
async function eraseOwn(userId, transaction) {
  await sequelize.query('DELETE FROM agent_events WHERE user_id = :userId', { replacements: { userId }, transaction });
}

module.exports = { OUTBOX_EVENTS, cancelPendingForUser, eraseOwn, markProcessed, payloadOf, record, subjectOf };
