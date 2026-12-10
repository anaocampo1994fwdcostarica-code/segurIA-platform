// Cola persistente en PostgreSQL (ADR 0034): sin dependencias ni extensiones. Cada transición es una
// sentencia atómica; el reclamo usa FOR UPDATE SKIP LOCKED, por lo que dos procesos nunca toman el
// mismo trabajo. Un trabajo 'running' tiene arrendamiento: si vence, se recupera.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');

const select = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

const CAMEL = { policy_id: 'policyId', policy_version_id: 'policyVersionId' };
const camel = (key) => CAMEL[key] ?? key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());

/** Fila SQL -> objeto con claves camelCase. */
const toJob = (row) =>
  row ? Object.fromEntries(Object.entries(row).map(([key, value]) => [camel(key), value])) : null;

/**
 * Inserta el trabajo o devuelve el existente con la misma clave de idempotencia.
 * `status`: 'queued' o 'skipped' (con `skipReason`; se cierra al instante).
 * @returns {Promise<{ job, created }>}
 */
async function enqueue(entry, transaction) {
  const rows = await select(
    `INSERT INTO agent_jobs
       (user_id, agent, trigger_event, trigger_mode, subject_type, subject_id, subject_key, policy_id,
        policy_version_id, agent_version, input_hash, idempotency_key, status, skip_reason, max_attempts,
        parent_job_id, finished_at)
     VALUES (:userId, :agent, :triggerEvent, :triggerMode, :subjectType, CAST(:subjectId AS uuid), :subjectKey,
        CAST(:policyId AS uuid), CAST(:policyVersionId AS uuid), :agentVersion, :inputHash, :idempotencyKey,
        :status, :skipReason, :maxAttempts, CAST(:parentJobId AS uuid),
        CASE WHEN :status = 'queued' THEN NULL ELSE now() END)
     ON CONFLICT (user_id, agent, idempotency_key) DO NOTHING
     RETURNING *`,
    {
      subjectId: null,
      subjectKey: '',
      policyId: null,
      policyVersionId: null,
      skipReason: null,
      parentJobId: null,
      maxAttempts: env.AGENT_JOBS_MAX_ATTEMPTS,
      ...entry,
    },
    transaction,
  );
  if (rows.length > 0) return { job: toJob(rows[0]), created: true };
  const [existing] = await select(
    'SELECT * FROM agent_jobs WHERE user_id = :userId AND agent = :agent AND idempotency_key = :idempotencyKey',
    { userId: entry.userId, agent: entry.agent, idempotencyKey: entry.idempotencyKey },
    transaction,
  );
  return { job: toJob(existing), created: false };
}

/**
 * Vuelve a poner en cola un trabajo ya cerrado. Solo si le quedan intentos: el tope de intentos
 * acota el gasto de un mismo trabajo. `reasons` limita qué omisiones pueden reintentarse.
 */
async function requeue(id, { mode, includeFailed }) {
  const rows = await select(
    `UPDATE agent_jobs SET status = 'queued', skip_reason = NULL, error_code = NULL, finished_at = NULL,
       lease_expires_at = NULL, locked_by = NULL, lease_token = NULL, trigger_mode = :mode, updated_at = now()
     WHERE id = :id AND attempts < max_attempts
       AND (status = 'skipped' OR (status = 'failed' AND :includeFailed))
     RETURNING *`,
    { id, mode, includeFailed },
  );
  return toJob(rows[0]);
}

/**
 * Reclama un trabajo en cola (el más antiguo, o el indicado): running, un intento más y
 * arrendamiento y un token de cerco nuevo (`leaseToken`). Devuelve null si no hay ninguno disponible. Sin `id`, solo toma eventos cuya entrada
 * se reconstruye desde la fila (`events`): los que se ejecutan en línea llevan su entrada en memoria.
 */
async function claim({ workerId, events, id = null, includeParked = true, granted = [] }) {
  const rows = await select(
    `UPDATE agent_jobs SET status = 'running', attempts = attempts + 1, locked_by = :workerId,
       lease_expires_at = now() + make_interval(secs => :leaseSeconds), lease_token = gen_random_uuid(),
       skip_reason = NULL, started_at = coalesce(started_at, now()), updated_at = now()
     WHERE id = (
       SELECT id FROM agent_jobs
       WHERE status = 'queued' AND attempts < max_attempts
         AND (CASE WHEN CAST(:id AS uuid) IS NULL THEN trigger_event = ANY(CAST(:events AS text[]))
                   ELSE id = CAST(:id AS uuid) END)
         AND (CAST(:id AS uuid) IS NOT NULL OR :includeParked OR skip_reason IS NULL
              OR id = ANY(CAST(:granted AS uuid[])))
       ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING *`,
    {
      workerId,
      events: `{${events.join(',')}}`,
      id,
      includeParked,
      granted: `{${granted.join(',')}}`,
      leaseSeconds: env.AGENT_JOBS_LEASE_SECONDS,
    },
  );
  return toJob(rows[0]);
}

/**
 * Cierra un trabajo en ejecución. `refund`: devuelve el intento cuando no se llegó a gastar
 * (proveedor no disponible). Solo cierra lo que sigue 'running' Y conserva el token de cerco: si el
 * arrendamiento venció y otro trabajador lo reclamó, el token ya no coincide y NO escribe nada (null).
 */
async function finish(
  id,
  { status, skipReason = null, errorCode = null, runId = null, interactionId = null, refund = false, leaseToken },
  transaction,
) {
  const rows = await select(
    `UPDATE agent_jobs SET status = :status, skip_reason = :skipReason, error_code = coalesce(:errorCode, error_code),
       run_id = CAST(:runId AS uuid), interaction_id = CAST(:interactionId AS uuid),
       attempts = CASE WHEN :refund THEN greatest(attempts - 1, 0) ELSE attempts END,
       finished_at = now(), lease_expires_at = NULL, locked_by = NULL, lease_token = NULL, updated_at = now()
     WHERE id = :id AND status = 'running' AND lease_token = CAST(:leaseToken AS uuid)
     RETURNING *`,
    { id, status, skipReason, errorCode, runId, interactionId, refund, leaseToken: leaseToken ?? null },
    transaction,
  );
  return toJob(rows[0]);
}

/**
 * ADR 0035: devuelve a la cola un trabajo reclamado que no puede usar la IA real. No consume el
 * intento y conserva el cerco. Queda pendiente hasta que se autorice o lo pida una persona.
 */
async function park(id, leaseToken) {
  const rows = await select(
    `UPDATE agent_jobs SET status = 'queued', skip_reason = 'AWAITING_AUTHORIZATION',
       attempts = greatest(attempts - 1, 0), lease_expires_at = NULL, locked_by = NULL, lease_token = NULL,
       updated_at = now()
     WHERE id = :id AND status = 'running' AND lease_token = CAST(:leaseToken AS uuid)
     RETURNING *`,
    { id, leaseToken: leaseToken ?? null },
  );
  return toJob(rows[0]);
}

/**
 * ADR 0035: un pendiente de autorización queda obsoleto cuando hay otro trabajo (`keepId`) o un
 * resultado vigente para el mismo sujeto. Cerrarlo evita llamadas repetidas al autorizar.
 */
async function closeParked({ userId, agent, subjectType, subjectId, subjectKey, keepId = null }) {
  await select(
    `UPDATE agent_jobs SET status = 'skipped', skip_reason = 'RESULT_CURRENT', finished_at = now(), updated_at = now()
     WHERE user_id = :userId AND agent = :agent AND subject_type = :subjectType
       AND subject_id IS NOT DISTINCT FROM CAST(:subjectId AS uuid) AND subject_key = :subjectKey
       AND status = 'queued' AND skip_reason = 'AWAITING_AUTHORIZATION'
       AND id IS DISTINCT FROM CAST(:keepId AS uuid)
     RETURNING id`,
    { userId, agent, subjectType, subjectId: subjectId ?? null, subjectKey: subjectKey ?? '', keepId },
  );
}

/** Cierra como omitido un trabajo que aún no empezó. */
async function skipQueued(id, skipReason) {
  const rows = await select(
    `UPDATE agent_jobs SET status = 'skipped', skip_reason = :skipReason, finished_at = now(), updated_at = now()
     WHERE id = :id AND status = 'queued' RETURNING *`,
    { id, skipReason },
  );
  return toJob(rows[0]);
}

/** Revocación de consentimiento: los trabajos en cola del titular dejan de poder ejecutarse. */
async function cancelQueuedForUser(userId, transaction) {
  const rows = await select(
    `UPDATE agent_jobs SET status = 'skipped', skip_reason = 'CONSENT_REVOKED', finished_at = now(), updated_at = now()
     WHERE user_id = :userId AND status = 'queued' RETURNING id`,
    { userId },
    transaction,
  );
  return rows.length;
}

/**
 * Trabajos 'running' con arrendamiento vencido. Un huérfano pudo haber gastado: cuenta como intento;
 * con el tope alcanzado (o si no se puede reconstruir su entrada) pasa a 'failed'.
 */
async function recover({ inlineEvents }) {
  const rows = await select(
    `UPDATE agent_jobs SET
       status = CASE WHEN attempts >= max_attempts OR trigger_event = ANY(CAST(:inlineEvents AS text[])) THEN 'failed' ELSE 'queued' END,
       finished_at = CASE WHEN attempts >= max_attempts OR trigger_event = ANY(CAST(:inlineEvents AS text[])) THEN now() ELSE NULL END,
       error_code = 'JOB_ORPHANED', lease_expires_at = NULL, locked_by = NULL, lease_token = NULL, updated_at = now()
     WHERE status = 'running' AND lease_expires_at < now()
     RETURNING id, status`,
    { inlineEvents: `{${inlineEvents.join(',')}}` },
  );
  // Un trabajo en línea que quedó en cola (el proceso cayó antes de reclamarlo) no puede reconstruirse.
  const stranded = await select(
    `UPDATE agent_jobs SET status = 'failed', error_code = 'JOB_ORPHANED', finished_at = now(), updated_at = now()
     WHERE status = 'queued' AND trigger_event = ANY(CAST(:inlineEvents AS text[]))
       AND created_at < now() - interval '5 minutes' RETURNING id`,
    { inlineEvents: `{${inlineEvents.join(',')}}` },
  );
  return {
    recovered: rows.length + stranded.length,
    requeued: rows.filter((row) => row.status === 'queued').length,
  };
}

/**
 * ¿Este trabajador sigue siendo el dueño del arrendamiento? Se consulta antes de gastar: un trabajo
 * recuperado y reclamado por otro no debe volver a llamar al modelo.
 */
async function holdsLease(id, leaseToken) {
  const rows = await select(
    "SELECT 1 FROM agent_jobs WHERE id = :id AND status = 'running' AND lease_token = CAST(:leaseToken AS uuid)",
    { id, leaseToken: leaseToken ?? null },
  );
  return rows.length > 0;
}

/** Activaciones automáticas del titular que ya llegaron a ejecutarse en las últimas 24 h. */
async function countAutomaticStarted(userId, excludeId) {
  const [row] = await select(
    `SELECT count(*)::int AS total FROM agent_jobs
     WHERE user_id = :userId AND trigger_mode = 'automatic' AND attempts > 0 AND id <> :excludeId
       AND created_at >= now() - interval '24 hours'`,
    { userId, excludeId },
  );
  return row.total;
}

const get = async (id) => toJob((await select('SELECT * FROM agent_jobs WHERE id = :id', { id }))[0]);

/** Hay trabajos en cola que el vaciado puede ejecutar. */
async function hasQueued(events, { includeParked = true, granted = [] } = {}) {
  const [row] = await select(
    `SELECT EXISTS (SELECT 1 FROM agent_jobs WHERE status = 'queued' AND attempts < max_attempts
       AND trigger_event = ANY(CAST(:events AS text[]))
       AND (:includeParked OR skip_reason IS NULL OR id = ANY(CAST(:granted AS uuid[])))) AS found`,
    { events: `{${events.join(',')}}`, includeParked, granted: `{${granted.join(',')}}` },
  );
  return row.found;
}

/** Último trabajo de un sujeto (cualquier estado), para las lecturas de estado. */
async function latestForSubject({ userId, agent, subjectType, subjectId, subjectKey }) {
  const [row] = await select(
    `SELECT * FROM agent_jobs
     WHERE user_id = :userId AND agent = :agent AND subject_type = :subjectType
       AND subject_id IS NOT DISTINCT FROM CAST(:subjectId AS uuid) AND subject_key = :subjectKey
     ORDER BY created_at DESC LIMIT 1`,
    { userId, agent, subjectType, subjectId: subjectId ?? null, subjectKey: subjectKey ?? '' },
  );
  return toJob(row);
}

/** Activaciones automáticas del titular en las últimas 24 h: ejecutadas o aún en cola/curso. */
async function countAutomaticCommitted(userId) {
  const [row] = await select(
    `SELECT count(*)::int AS total FROM agent_jobs
     WHERE user_id = :userId AND trigger_mode = 'automatic' AND created_at >= now() - interval '24 hours'
       AND (attempts > 0 OR status IN ('queued','running'))`,
    { userId },
  );
  return row.total;
}

/** RF-17: baja de cuenta. */
async function eraseOwn(userId, transaction) {
  // Primero los resultados (referencian trabajos); la cascada desde ai_interactions ya los cubriría.
  await sequelize.query('DELETE FROM agent_results WHERE user_id = :userId', { replacements: { userId }, transaction });
  await sequelize.query('DELETE FROM agent_jobs WHERE user_id = :userId', { replacements: { userId }, transaction });
}

module.exports = {
  cancelQueuedForUser,
  claim,
  closeParked,
  countAutomaticCommitted,
  countAutomaticStarted,
  enqueue,
  eraseOwn,
  finish,
  get,
  hasQueued,
  holdsLease,
  latestForSubject,
  park,
  recover,
  requeue,
  skipQueued,
  toJob,
};
