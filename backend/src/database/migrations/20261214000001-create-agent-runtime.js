// ADR 0032: trazabilidad de ejecuciones de agentes y memoria episódica. La traza no guarda
// prompts, argumentos de texto, resultados ni razonamiento; el contenido de la memoria va cifrado.
const AGENTS = `('policy_reader','coverage_ai','exclusion_ai','cost_advisor','document_check','seguro_chat','claim_assistant','financial_insights')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE agent_runs (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        parent_run_id UUID,
        agent VARCHAR(24) NOT NULL CONSTRAINT agent_runs_agent_ck CHECK (agent IN ${AGENTS}),
        policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID REFERENCES policy_versions(id) ON DELETE CASCADE,
        stop_reason VARCHAR(24) NOT NULL CONSTRAINT agent_runs_stop_ck CHECK (stop_reason IN
          ('final','clarification','abstention','step_limit','tool_limit','time_limit','token_limit',
           'repetition_limit','invalid_decisions','error')),
        error_code VARCHAR(40),
        prompt_version VARCHAR(40) NOT NULL,
        is_simulated BOOLEAN NOT NULL,
        model VARCHAR(60),
        decisions SMALLINT NOT NULL CONSTRAINT agent_runs_decisions_ck CHECK (decisions >= 0),
        tool_calls SMALLINT NOT NULL CONSTRAINT agent_runs_tools_ck CHECK (tool_calls >= 0),
        steps JSONB NOT NULL DEFAULT '[]'::jsonb,
        input_tokens INTEGER,
        output_tokens INTEGER,
        latency_ms INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX agent_runs_user_idx ON agent_runs (user_id, created_at)');
      await query('CREATE INDEX agent_runs_version_idx ON agent_runs (policy_version_id)');
      await query('CREATE INDEX agent_runs_policy_idx ON agent_runs (policy_id)');

      await query(`CREATE TABLE agent_memories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        agent VARCHAR(24) NOT NULL CONSTRAINT agent_memories_agent_ck CHECK (agent IN ${AGENTS}),
        memory_type VARCHAR(12) NOT NULL CONSTRAINT agent_memories_type_ck
          CHECK (memory_type IN ('episodic','preference')),
        policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID REFERENCES policy_versions(id) ON DELETE CASCADE,
        claim_tracking_id UUID REFERENCES claim_trackings(id) ON DELETE CASCADE,
        conversation_id UUID REFERENCES chat_conversations(id) ON DELETE CASCADE,
        run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
        content_encrypted TEXT NOT NULL,
        source_fingerprint VARCHAR(64) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        invalidated_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query(
        'CREATE INDEX agent_memories_recall_idx ON agent_memories (user_id, agent, policy_version_id, expires_at)',
      );
      for (const column of ['policy_id', 'policy_version_id', 'claim_tracking_id', 'conversation_id', 'run_id'])
        await query(`CREATE INDEX agent_memories_${column}_idx ON agent_memories (${column})`);

      // RF-17: la fila de users se anonimiza, no se borra; se rechazan escrituras tras la baja.
      for (const table of ['agent_runs', 'agent_memories'])
        await query(`CREATE TRIGGER ${table}_open_account BEFORE INSERT ON ${table}
          FOR EACH ROW EXECUTE FUNCTION reject_closed_account('user_id')`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of ['agent_memories', 'agent_runs'])
        await queryInterface.sequelize.query(`DROP TABLE ${table}`, { transaction });
    });
  },
};
