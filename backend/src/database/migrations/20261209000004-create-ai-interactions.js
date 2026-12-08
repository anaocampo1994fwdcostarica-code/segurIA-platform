// Fases 3 y 4: trazabilidad de agentes, citas y conversaciones. Prompts nunca se guardan;
// resultados y mensajes se guardan cifrados (AES-256-GCM).
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE ai_interactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        agent VARCHAR(24) NOT NULL CONSTRAINT ai_interactions_agent_ck CHECK (agent IN
          ('policy_reader','coverage_ai','exclusion_ai','cost_advisor','document_check','seguro_chat')),
        policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID REFERENCES policy_versions(id) ON DELETE CASCADE,
        prompt_version VARCHAR(40) NOT NULL,
        status VARCHAR(24) NOT NULL CONSTRAINT ai_interactions_status_ck CHECK (status IN
          ('answered','insufficient_info','blocked_by_validator','provider_error')),
        is_simulated BOOLEAN NOT NULL,
        model VARCHAR(60),
        input_tokens INTEGER,
        output_tokens INTEGER,
        latency_ms INTEGER,
        error_code VARCHAR(40),
        result_encrypted TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX ai_interactions_user_idx ON ai_interactions (user_id, created_at)');
      await query('CREATE INDEX ai_interactions_version_idx ON ai_interactions (policy_version_id, agent, created_at)');
      await query(`CREATE TABLE ai_citations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        ai_interaction_id UUID NOT NULL REFERENCES ai_interactions(id) ON DELETE CASCADE,
        extracted_clause_id UUID REFERENCES extracted_clauses(id) ON DELETE CASCADE,
        knowledge_article_id UUID REFERENCES knowledge_articles(id) ON DELETE RESTRICT,
        quoted_fragment VARCHAR(500) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT ai_citations_source_ck CHECK (num_nonnulls(extracted_clause_id, knowledge_article_id) = 1)
      )`);
      await query('CREATE INDEX ai_citations_interaction_idx ON ai_citations (ai_interaction_id)');
      await query(`CREATE TABLE chat_conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
        policy_version_id UUID NOT NULL REFERENCES policy_versions(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX chat_conversations_user_idx ON chat_conversations (user_id, updated_at)');
      await query(`CREATE TABLE chat_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
        role VARCHAR(10) NOT NULL CONSTRAINT chat_messages_role_ck CHECK (role IN ('user','assistant')),
        content_encrypted TEXT NOT NULL,
        ai_interaction_id UUID REFERENCES ai_interactions(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX chat_messages_conversation_idx ON chat_messages (conversation_id, created_at)');
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of ['chat_messages', 'chat_conversations', 'ai_citations', 'ai_interactions'])
        await queryInterface.sequelize.query(`DROP TABLE ${table}`, { transaction });
    });
  },
};
