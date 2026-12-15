// Base en memoria que interpreta las sentencias SQL de la cola de agentes (agent_jobs y
// agent_results) para probar su semántica SIN PostgreSQL: idempotencia por clave única, reclamo
// exclusivo (cada reclamo es una sola sentencia síncrona, como lo es SKIP LOCKED en PostgreSQL),
// arrendamiento y recuperación. La atomicidad real se prueba en las pruebas de integración.
const norm = (sql) => sql.replace(/\s+/g, ' ').trim();

function createFakeAgentDb() {
  const db = {
    jobs: [],
    results: [],
    deletes: [],
    accountOpen: true,
    automaticStarted: 0,
    sequence: 0,
    statements: [],
  };
  const nextId = (prefix) => `${prefix}-${++db.sequence}`;
  const jobRow = (r) => ({
    id: nextId('job'),
    user_id: r.userId,
    agent: r.agent,
    trigger_event: r.triggerEvent,
    trigger_mode: r.triggerMode,
    subject_type: r.subjectType,
    subject_id: r.subjectId ?? null,
    subject_key: r.subjectKey ?? '',
    policy_id: r.policyId ?? null,
    policy_version_id: r.policyVersionId ?? null,
    agent_version: r.agentVersion,
    input_hash: r.inputHash,
    idempotency_key: r.idempotencyKey,
    status: r.status,
    skip_reason: r.skipReason ?? null,
    attempts: 0,
    max_attempts: r.maxAttempts,
    parent_job_id: r.parentJobId ?? null,
    run_id: null,
    interaction_id: null,
    error_code: null,
    locked_by: null,
    lease_token: null,
    lease_expires_at: null,
    started_at: null,
    finished_at: r.status === 'queued' ? null : 'now',
    created_at: db.sequence,
  });

  const hasArray = (literal, value) => literal.replace(/[{}]/g, '').split(',').filter(Boolean).includes(value);

  async function query(sql, options = {}) {
    const text = norm(sql);
    const r = options.replacements ?? {};
    db.statements.push(text);

    if (text.startsWith('INSERT INTO agent_jobs')) {
      const clash = db.jobs.find(
        (j) => j.user_id === r.userId && j.agent === r.agent && j.idempotency_key === r.idempotencyKey,
      );
      if (clash) return [];
      const row = jobRow(r);
      db.jobs.push(row);
      return [{ ...row }];
    }
    if (text.startsWith('SELECT * FROM agent_jobs WHERE user_id = :userId AND agent = :agent AND idempotency_key')) {
      const row = db.jobs.find(
        (j) => j.user_id === r.userId && j.agent === r.agent && j.idempotency_key === r.idempotencyKey,
      );
      return row ? [{ ...row }] : [];
    }
    if (text.startsWith("UPDATE agent_jobs SET status = 'queued', skip_reason = NULL")) {
      const row = db.jobs.find(
        (j) =>
          j.id === r.id &&
          j.attempts < j.max_attempts &&
          (j.status === 'skipped' || (j.status === 'failed' && r.includeFailed)),
      );
      if (!row) return [];
      Object.assign(row, {
        status: 'queued',
        skip_reason: null,
        error_code: null,
        finished_at: null,
        trigger_mode: r.mode,
      });
      return [{ ...row }];
    }
    if (text.startsWith("UPDATE agent_jobs SET status = 'running'")) {
      const candidates = db.jobs
        .filter((j) => j.status === 'queued' && j.attempts < j.max_attempts)
        .filter((j) => (r.id ? j.id === r.id : hasArray(r.events, j.trigger_event)))
        .sort((a, b) => a.created_at - b.created_at);
      const row = candidates[0];
      if (!row) return [];
      Object.assign(row, {
        status: 'running',
        attempts: row.attempts + 1,
        locked_by: r.workerId,
        lease_token: nextId('token'),
        lease_expires_at: 'valid',
        started_at: row.started_at ?? 'now',
      });
      return [{ ...row }];
    }
    if (text.startsWith('UPDATE agent_jobs SET status = :status, skip_reason = :skipReason, error_code')) {
      const row = db.jobs.find(
        (j) => j.id === r.id && j.status === 'running' && j.lease_token && j.lease_token === r.leaseToken,
      );
      if (!row) return [];
      Object.assign(row, {
        status: r.status,
        skip_reason: r.skipReason,
        error_code: r.errorCode ?? row.error_code,
        run_id: r.runId,
        interaction_id: r.interactionId,
        attempts: r.refund ? Math.max(row.attempts - 1, 0) : row.attempts,
        finished_at: 'now',
        lease_expires_at: null,
        locked_by: null,
        lease_token: null,
      });
      return [{ ...row }];
    }
    if (text.includes("SET status = 'skipped', skip_reason = 'RESULT_CURRENT'")) {
      const rows = db.jobs.filter(
        (j) =>
          j.user_id === r.userId &&
          j.agent === r.agent &&
          j.subject_type === r.subjectType &&
          j.subject_id === r.subjectId &&
          j.status === 'queued' &&
          j.skip_reason === 'AWAITING_AUTHORIZATION' &&
          j.id !== r.keepId,
      );
      for (const row of rows) Object.assign(row, { status: 'skipped', skip_reason: 'RESULT_CURRENT' });
      return rows.map((row) => ({ id: row.id }));
    }
    if (text.includes("skip_reason = 'CONSENT_REVOKED'") && text.includes("status = 'queued' RETURNING id")) {
      const rows = db.jobs.filter((j) => j.user_id === r.userId && j.status === 'queued');
      for (const row of rows)
        Object.assign(row, { status: 'skipped', skip_reason: 'CONSENT_REVOKED', finished_at: 'now' });
      return rows.map((row) => ({ id: row.id }));
    }
    if (text.includes("WHERE status = 'running' AND lease_expires_at < now()")) {
      const rows = db.jobs.filter((j) => j.status === 'running' && j.lease_expires_at === 'expired');
      for (const row of rows) {
        const fail = row.attempts >= row.max_attempts || hasArray(r.inlineEvents, row.trigger_event);
        Object.assign(row, {
          status: fail ? 'failed' : 'queued',
          finished_at: fail ? 'now' : null,
          error_code: 'JOB_ORPHANED',
          lease_expires_at: null,
          locked_by: null,
          lease_token: null,
        });
      }
      return rows.map((row) => ({ id: row.id, status: row.status }));
    }
    if (text.includes("status = 'queued' AND trigger_event = ANY(CAST(:inlineEvents AS text[])) AND created_at <"))
      return [];
    if (text.startsWith('SELECT count(*)::int AS total FROM agent_jobs')) return [{ total: db.automaticStarted }];
    if (text.startsWith("SELECT EXISTS (SELECT 1 FROM agent_jobs WHERE status = 'queued'")) {
      return [
        {
          found: db.jobs.some(
            (j) => j.status === 'queued' && j.attempts < j.max_attempts && hasArray(r.events, j.trigger_event),
          ),
        },
      ];
    }
    if (text.startsWith('SELECT * FROM agent_jobs WHERE user_id = :userId AND agent = :agent AND subject_type')) {
      const rows = db.jobs
        .filter(
          (j) =>
            j.user_id === r.userId &&
            j.agent === r.agent &&
            j.subject_type === r.subjectType &&
            (j.subject_id ?? null) === (r.subjectId ?? null) &&
            j.subject_key === r.subjectKey,
        )
        .sort((a, b) => b.created_at - a.created_at);
      return rows[0] ? [{ ...rows[0], created_at: new Date(2026, 0, rows[0].created_at) }] : [];
    }
    // Cerco (fencing): ¿sigue vigente el token de arrendamiento del trabajo?
    if (
      text.startsWith("SELECT 1 FROM agent_jobs WHERE id = :id AND status = 'running' AND lease_token") ||
      text.startsWith("SELECT id FROM agent_jobs WHERE id = :jobId AND status = 'running' AND lease_token")
    ) {
      const id = r.id ?? r.jobId;
      const row = db.jobs.find((j) => j.id === id && j.status === 'running' && j.lease_token === r.leaseToken);
      return row ? [{ id: row.id }] : [];
    }
    // Bandeja de eventos (outbox) y reconciliación: sin filas en esta simulación.
    if (/agent_events|^WITH recent AS|^SELECT c.id AS claim_id/.test(text)) {
      db.statements.push('outbox');
      return [];
    }
    if (text.startsWith('SELECT 1 FROM users')) return db.accountOpen ? [{ '?column?': 1 }] : [];
    if (text.startsWith('DELETE FROM agent_results') || text.startsWith('DELETE FROM agent_jobs')) {
      db.deletes.push({ text, userId: r.userId });
      return [];
    }
    // agent_results
    if (text.includes('pg_advisory_xact_lock')) return [];
    if (text.startsWith('UPDATE agent_results SET superseded_at = now()')) {
      const rows = db.results.filter(
        (x) =>
          x.user_id === r.userId &&
          x.agent === r.agent &&
          x.subject_type === r.subjectType &&
          (x.subject_id ?? null) === (r.subjectId ?? null) &&
          x.subject_key === r.subjectKey &&
          x.result_key === r.resultKey &&
          !x.superseded_at,
      );
      for (const row of rows) row.superseded_at = 'now';
      return rows.map((row) => ({ id: row.id }));
    }
    if (text.startsWith('INSERT INTO agent_results')) {
      const row = {
        id: nextId('result'),
        user_id: r.userId,
        agent: r.agent,
        subject_type: r.subjectType,
        subject_id: r.subjectId ?? null,
        subject_key: r.subjectKey,
        result_key: r.resultKey,
        policy_id: r.policyId,
        policy_version_id: r.policyVersionId,
        interaction_id: r.interactionId,
        job_id: r.jobId,
        agent_version: r.agentVersion,
        input_hash: r.inputHash,
        status: r.status,
        mode: r.mode,
        superseded_at: null,
        created_at: new Date(2026, 0, ++db.sequence),
      };
      db.results.push(row);
      return [{ ...row }];
    }
    if (text.startsWith('SELECT * FROM agent_results WHERE user_id = :userId AND agent = :agent')) {
      const row = db.results.find(
        (x) =>
          x.user_id === r.userId &&
          x.agent === r.agent &&
          x.subject_type === r.subjectType &&
          (x.subject_id ?? null) === (r.subjectId ?? null) &&
          x.subject_key === r.subjectKey &&
          x.result_key === r.resultKey &&
          !x.superseded_at,
      );
      return row ? [{ ...row }] : [];
    }
    throw new Error(`Sentencia no prevista por la base falsa: ${text.slice(0, 80)}`);
  }

  return { db, query };
}

module.exports = { createFakeAgentDb };
