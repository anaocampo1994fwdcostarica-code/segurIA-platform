// Reconciliador determinista de la bandeja de eventos (ADR 0034, corrección de robustez). NO llama al
// modelo ni encola por su cuenta fuera de las reglas normales: reutiliza `register`/`registerAll`
// (idempotencia por huella, un solo trabajo por clave, guardas de consentimiento y de gasto). Se ejecuta
// al arrancar y al inicio de cada vaciado, siempre ACOTADO: un lote, solo titulares con
// consentimiento vigente y solo hechos de las últimas 24 h.
//   1. Bandeja: eventos 'pending' que la vía directa no llegó a convertir (cierre entre el commit
//      de negocio y el encolado) -> trabajos.
//   2. Red de seguridad: estados de negocio sin resultado vigente ni trabajo (análisis confirmado sin
//      Coverage/Exclusion; trámite cuya huella cambió) -> trabajos, respetando AGENT_AUTO_DAILY_LIMIT.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');
const { TERMINAL_CLAIM_STATES } = require('./constants');
const guards = require('./guards');
const queue = require('./job-queue');
const { systemContext } = require('./job-context');
const { payloadOf } = require('./outbox');

const BATCH = 20;
const SAFETY_BATCH = 10;
const MAX_EVENT_ATTEMPTS = 5;
const SAFETY_GRACE_SECONDS = 300; // deja actuar a la vía directa y a la agrupación de requisitos (60 s)
const RETENTION_DAYS = 7;

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

// Último consentimiento de IA del titular = otorgado (prefiltro barato; la guarda exacta se aplica después).
const CONSENTED = `(SELECT uc.decision FROM user_consents uc WHERE uc.user_id = u.id AND uc.purpose = 'ai_processing'
  ORDER BY uc.granted_at DESC, uc.created_at DESC LIMIT 1) = 'granted'`;

/** Caduca lo pendiente de más de 24 h y purga lo cerrado de más de 7 días. */
async function housekeeping() {
  await select(
    `UPDATE agent_events SET status = 'failed', updated_at = now()
     WHERE status = 'pending' AND created_at < now() - interval '24 hours' RETURNING id`,
  );
  await select(
    `DELETE FROM agent_events WHERE status <> 'pending' AND created_at < now() - make_interval(days => :days)
     RETURNING id`,
    { days: RETENTION_DAYS },
  );
}

/** Guarda de encolado con caché por titular dentro del lote. */
function consentGate() {
  const cache = new Map();
  return async (userId) => {
    if (!cache.has(userId)) cache.set(userId, (await guards.enqueueGuard(systemContext(userId))) === null);
    return cache.get(userId);
  };
}

async function closeEvent(id, status) {
  await select(
    `UPDATE agent_events SET status = :status, attempts = attempts + 1, updated_at = now(),
       processed_at = CASE WHEN :status = 'processed' THEN now() ELSE processed_at END
     WHERE id = :id AND status = 'pending' RETURNING id`,
    { id, status },
  );
}

/** 1. Eventos pendientes de la bandeja -> trabajos. */
async function convertPending({ registerAll }, batch) {
  const rows = await select(
    `SELECT e.* FROM agent_events e JOIN users u ON u.id = e.user_id AND u.status = 'active' AND u.role = 'insured'
     WHERE e.status = 'pending' AND e.attempts < :maxAttempts AND e.created_at >= now() - interval '24 hours'
       AND ${CONSENTED}
     ORDER BY e.created_at LIMIT :batch`,
    { batch, maxAttempts: MAX_EVENT_ATTEMPTS },
  );
  const allowed = consentGate();
  let converted = 0;
  for (const row of rows) {
    if (!(await allowed(row.user_id))) continue; // sin consentimiento vigente se queda pendiente (caduca a las 24 h)
    try {
      await registerAll(systemContext(row.user_id), row.event, payloadOf(row), { safe: false });
      await closeEvent(row.id, 'processed');
      converted += 1;
    } catch (error) {
      // El sujeto ya no existe: no hay nada que reintentar. Otro fallo se reintenta con tope.
      await closeEvent(
        row.id,
        error?.code === 'NOT_FOUND' || row.attempts + 1 >= MAX_EVENT_ATTEMPTS ? 'failed' : 'pending',
      );
    }
  }
  return converted;
}

/** Cupo automático restante del titular (respeta AGENT_AUTO_DAILY_LIMIT, contando lo ya en cola). */
function autoBudget() {
  const left = new Map();
  return {
    async take(userId) {
      if (!left.has(userId))
        left.set(userId, env.AGENT_AUTO_DAILY_LIMIT - (await queue.countAutomaticCommitted(userId)));
      if (left.get(userId) <= 0) return false;
      left.set(userId, left.get(userId) - 1);
      return true;
    },
  };
}

/** 2a. Análisis confirmado sin resultado vigente ni trabajo de CoverageAI/ExclusionAI. */
async function safetyNetPolicies({ register }, { batch, grace }, budget, allowed) {
  const rows = await select(
    `WITH recent AS (
       SELECT c.policy_version_id AS version_id, max(c.confirmed_at) AS confirmed_at
       FROM extracted_clauses c
       WHERE c.superseded_at IS NULL AND c.confirmed_at >= now() - interval '24 hours'
         AND c.confirmed_at <= now() - make_interval(secs => :grace)
       GROUP BY c.policy_version_id)
     SELECT r.version_id, pv.policy_id, p.owner_user_id AS user_id, a.agent
     FROM recent r
     JOIN policy_versions pv ON pv.id = r.version_id
     JOIN policies p ON p.id = pv.policy_id
     JOIN users u ON u.id = p.owner_user_id AND u.status = 'active' AND u.role = 'insured'
     CROSS JOIN (VALUES ('coverage_ai'), ('exclusion_ai')) AS a(agent)
     WHERE ${CONSENTED}
       AND NOT EXISTS (SELECT 1 FROM agent_results x WHERE x.user_id = p.owner_user_id AND x.agent = a.agent
         AND x.subject_type = 'policy_version' AND x.subject_id = r.version_id AND x.superseded_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM agent_jobs j WHERE j.user_id = p.owner_user_id AND j.agent = a.agent
         AND j.subject_type = 'policy_version' AND j.subject_id = r.version_id AND j.created_at >= r.confirmed_at)
     ORDER BY r.confirmed_at, a.agent LIMIT :batch`,
    { batch, grace },
  );
  let enqueued = 0;
  for (const row of rows) {
    if (!(await allowed(row.user_id)) || !(await budget.take(row.user_id))) continue;
    const payload = { policyId: row.policy_id, versionId: row.version_id };
    try {
      const entry = await register(systemContext(row.user_id), 'analysis_confirmed', row.agent, payload);
      if (entry.outcome === 'queued') enqueued += 1;
    } catch {
      // Un sujeto problemático no detiene al resto; se reintenta en la siguiente pasada.
    }
  }
  return enqueued;
}

/** 2b. Trámite cuya huella cambió sin resultado ni trabajo posterior al último cambio. */
async function safetyNetClaims({ registerAll }, { batch, grace }, budget, allowed) {
  const rows = await select(
    `SELECT c.id AS claim_id, c.user_id, s.last_at,
       lpad(((extract(epoch FROM s.last_at) * 1000000)::bigint)::text, 64, '0') AS marker
     FROM claim_trackings c
     JOIN users u ON u.id = c.user_id AND u.status = 'active' AND u.role = 'insured'
     JOIN LATERAL (SELECT max(occurred_at) AS last_at FROM claim_tracking_steps st WHERE st.claim_tracking_id = c.id) s ON true
     WHERE s.last_at >= now() - interval '24 hours' AND s.last_at <= now() - make_interval(secs => :grace)
       AND c.status <> ALL(CAST(:terminal AS text[])) AND ${CONSENTED}
       AND NOT EXISTS (SELECT 1 FROM agent_jobs j WHERE j.user_id = c.user_id AND j.agent = 'document_check'
         AND j.subject_type = 'claim' AND j.subject_id = c.id AND j.created_at >= s.last_at)
       AND NOT EXISTS (SELECT 1 FROM agent_events e WHERE e.user_id = c.user_id AND e.event = 'claim_status_changed'
         AND e.subject_type = 'claim' AND e.subject_id = c.id
         AND e.fingerprint = lpad(((extract(epoch FROM s.last_at) * 1000000)::bigint)::text, 64, '0'))
     ORDER BY s.last_at LIMIT :batch`,
    { batch, grace, terminal: `{${TERMINAL_CLAIM_STATES.join(',')}}` },
  );
  let enqueued = 0;
  for (const row of rows) {
    if (!(await allowed(row.user_id))) continue;
    try {
      // Marca el cambio como evaluado: un trámite sin cambios de huella no se reevalúa en cada pasada.
      await select(
        `INSERT INTO agent_events (user_id, event, subject_type, subject_id, fingerprint, status, processed_at)
         VALUES (:userId, 'claim_status_changed', 'claim', CAST(:claimId AS uuid), :marker, 'processed', now())
         ON CONFLICT (user_id, event, subject_type, subject_id, fingerprint) DO NOTHING RETURNING id`,
        { userId: row.user_id, claimId: row.claim_id, marker: row.marker },
      );
      if (!(await budget.take(row.user_id))) continue;
      const summary = await registerAll(
        systemContext(row.user_id),
        'claim_status_changed',
        { claimId: row.claim_id },
        { safe: true },
      );
      enqueued += summary.queued;
    } catch {
      // Se reintenta en la siguiente pasada.
    }
  }
  return enqueued;
}

/**
 * Una pasada de reconciliación, acotada por lotes. `deps`: { register, registerAll } de agent-jobs
 * (se inyectan para no crear una dependencia circular). Nunca lanza.
 * @returns {Promise<{ converted: number, recovered: number }>}
 */
async function reconcile(
  deps,
  { batch = BATCH, safetyBatch = SAFETY_BATCH, graceSeconds = SAFETY_GRACE_SECONDS } = {},
) {
  const stats = { converted: 0, recovered: 0 };
  if (!env.AGENT_JOBS_ENABLED) return stats;
  try {
    await housekeeping();
    stats.converted = await convertPending(deps, batch);
    const budget = autoBudget();
    const allowed = consentGate();
    const options = { batch: safetyBatch, grace: graceSeconds };
    stats.recovered =
      (await safetyNetPolicies(deps, options, budget, allowed)) +
      (await safetyNetClaims(deps, options, budget, allowed));
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`Orquestación de agentes (reconciliación): ${error?.code ?? 'PROCESSING_ERROR'}`);
  }
  return stats;
}

module.exports = { reconcile };
