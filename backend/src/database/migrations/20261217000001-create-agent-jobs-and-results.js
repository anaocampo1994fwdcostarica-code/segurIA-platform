// ADR 0034: orquestación interna de agentes. `agent_jobs` es la cola persistente, idempotente y con
// arrendamiento; `agent_results` indexa el resultado vigente de cada agente (el contenido cifrado y
// las citas siguen en `ai_interactions` y `ai_citations`). No altera ninguna tabla previa.
const WORK_AGENTS = `('policy_reader','coverage_ai','exclusion_ai','cost_advisor','document_check','claim_assistant','financial_insights')`;
const EVENTS = `('policy_created','policy_version_added','analysis_requested','analysis_confirmed','insights_refresh_requested','claim_created','claim_document_attached','claim_status_changed','claim_insights_refresh_requested','finance_insights_requested','cost_estimate_requested')`;
const SUBJECTS = `('policy_version','claim','finance_scope','policy')`;
const SKIP_REASONS = `('CONSENT_REQUIRED','CONSENT_REVOKED','QUOTA','AUTO_LIMIT','BUDGET','NO_SOURCES','NO_DATA','NO_REQUIREMENTS','NOT_CONFIRMED','TERMINAL_STATE','RESULT_CURRENT','AI_DISABLED')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });

      await query(`CREATE TABLE agent_jobs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        agent VARCHAR(24) NOT NULL CONSTRAINT agent_jobs_agent_ck CHECK (agent IN ${WORK_AGENTS}),
        trigger_event VARCHAR(40) NOT NULL CONSTRAINT agent_jobs_event_ck CHECK (trigger_event IN ${EVENTS}),
        trigger_mode VARCHAR(10) NOT NULL CONSTRAINT agent_jobs_mode_ck CHECK (trigger_mode IN ('automatic','explicit')),
        subject_type VARCHAR(20) NOT NULL CONSTRAINT agent_jobs_subject_ck CHECK (subject_type IN ${SUBJECTS}),
        subject_id UUID,
        subject_key VARCHAR(64) NOT NULL DEFAULT '',
        policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID REFERENCES policy_versions(id) ON DELETE CASCADE,
        agent_version VARCHAR(40) NOT NULL,
        input_hash CHAR(64) NOT NULL,
        idempotency_key CHAR(64) NOT NULL,
        status VARCHAR(10) NOT NULL CONSTRAINT agent_jobs_status_ck
          CHECK (status IN ('queued','running','succeeded','skipped','failed')),
        skip_reason VARCHAR(30) CONSTRAINT agent_jobs_skip_ck CHECK (skip_reason IN ${SKIP_REASONS}),
        attempts SMALLINT NOT NULL DEFAULT 0,
        max_attempts SMALLINT NOT NULL DEFAULT 3,
        parent_job_id UUID REFERENCES agent_jobs(id) ON DELETE SET NULL,
        run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
        interaction_id UUID REFERENCES ai_interactions(id) ON DELETE SET NULL,
        error_code VARCHAR(40),
        locked_by UUID,
        lease_expires_at TIMESTAMPTZ,
        started_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT agent_jobs_attempts_ck CHECK (attempts >= 0 AND attempts <= max_attempts),
        CONSTRAINT agent_jobs_max_attempts_ck CHECK (max_attempts BETWEEN 1 AND 10),
        CONSTRAINT agent_jobs_subject_id_ck CHECK (subject_id IS NOT NULL OR subject_type = 'finance_scope'),
        CONSTRAINT agent_jobs_lease_ck CHECK (status <> 'running' OR lease_expires_at IS NOT NULL),
        CONSTRAINT agent_jobs_finished_ck CHECK (status IN ('succeeded','skipped','failed') OR finished_at IS NULL),
        CONSTRAINT agent_jobs_skip_reason_ck CHECK (status <> 'skipped' OR skip_reason IS NOT NULL),
        CONSTRAINT agent_jobs_idempotency_uk UNIQUE (user_id, agent, idempotency_key)
      )`);
      await query(
        "CREATE INDEX agent_jobs_pending_idx ON agent_jobs (created_at) WHERE status IN ('queued','running')",
      );
      await query('CREATE INDEX agent_jobs_user_idx ON agent_jobs (user_id, created_at DESC)');
      await query('CREATE INDEX agent_jobs_subject_idx ON agent_jobs (subject_type, subject_id)');
      for (const column of ['policy_id', 'policy_version_id', 'parent_job_id', 'run_id', 'interaction_id'])
        await query(`CREATE INDEX agent_jobs_${column}_idx ON agent_jobs (${column})`);

      await query(`CREATE TABLE agent_results (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        agent VARCHAR(24) NOT NULL CONSTRAINT agent_results_agent_ck CHECK (agent IN ${WORK_AGENTS}),
        subject_type VARCHAR(20) NOT NULL CONSTRAINT agent_results_subject_ck CHECK (subject_type IN ${SUBJECTS}),
        subject_id UUID,
        subject_key VARCHAR(64) NOT NULL DEFAULT '',
        result_key VARCHAR(64) NOT NULL DEFAULT 'current',
        policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID REFERENCES policy_versions(id) ON DELETE CASCADE,
        interaction_id UUID NOT NULL REFERENCES ai_interactions(id) ON DELETE CASCADE,
        job_id UUID REFERENCES agent_jobs(id) ON DELETE SET NULL,
        agent_version VARCHAR(40) NOT NULL,
        input_hash CHAR(64) NOT NULL,
        status VARCHAR(20) NOT NULL CONSTRAINT agent_results_status_ck
          CHECK (status IN ('answered','insufficient_info','provider_error','no_call')),
        mode VARCHAR(10) NOT NULL CONSTRAINT agent_results_mode_ck CHECK (mode IN ('live','simulated','none')),
        superseded_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT agent_results_subject_id_ck CHECK (subject_id IS NOT NULL OR subject_type = 'finance_scope')
      )`);
      // Un solo resultado vigente por sujeto. COALESCE: en finanzas el sujeto es el titular (sin id) y
      // un NULL no colisionaría en un índice único.
      await query(`CREATE UNIQUE INDEX agent_results_current_uk ON agent_results
        (user_id, agent, subject_type, COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid), subject_key, result_key)
        WHERE superseded_at IS NULL`);
      await query('CREATE INDEX agent_results_interaction_idx ON agent_results (interaction_id)');
      await query('CREATE INDEX agent_results_subject_idx ON agent_results (user_id, subject_type, subject_id)');
      for (const column of ['policy_id', 'policy_version_id', 'job_id'])
        await query(`CREATE INDEX agent_results_${column}_idx ON agent_results (${column})`);

      // RF-17: la fila de users se anonimiza, no se borra; se rechazan escrituras tras la baja.
      for (const table of ['agent_jobs', 'agent_results'])
        await query(`CREATE TRIGGER ${table}_open_account BEFORE INSERT ON ${table}
          FOR EACH ROW EXECUTE FUNCTION reject_closed_account('user_id')`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // agent_results referencia agent_jobs: se elimina primero. Los disparadores caen con las tablas.
      for (const table of ['agent_results', 'agent_jobs'])
        await queryInterface.sequelize.query(`DROP TABLE IF EXISTS ${table}`, { transaction });
    });
  },
};
