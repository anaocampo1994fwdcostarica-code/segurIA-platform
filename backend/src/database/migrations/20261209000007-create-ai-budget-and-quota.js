// Control de consumo de IA (ADR 0024): presupuesto global, intentos al proveedor y cuota diaria.
// Montos en nano-USD (BIGINT). Ninguna tabla guarda prompts, documentos ni respuestas.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE ai_budget (
        id SMALLINT PRIMARY KEY CONSTRAINT ai_budget_single_ck CHECK (id = 1),
        committed_nano BIGINT NOT NULL DEFAULT 0 CONSTRAINT ai_budget_committed_ck CHECK (committed_nano >= 0),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('INSERT INTO ai_budget (id) VALUES (1)');
      // Sin usuario ni claves foráneas: el gasto global no se pierde al suprimir una cuenta.
      await query(`CREATE TABLE ai_provider_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        operation_id UUID NOT NULL,
        attempt SMALLINT NOT NULL CONSTRAINT ai_provider_attempts_number_ck CHECK (attempt IN (1,2)),
        agent VARCHAR(24) NOT NULL,
        model VARCHAR(60) NOT NULL,
        thinking BOOLEAN NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'reserved' CONSTRAINT ai_provider_attempts_status_ck
          CHECK (status IN ('reserved','settled','uncertain','released')),
        outcome VARCHAR(24),
        reserved_nano BIGINT NOT NULL CONSTRAINT ai_provider_attempts_reserved_ck CHECK (reserved_nano > 0),
        charged_nano BIGINT NOT NULL CONSTRAINT ai_provider_attempts_charged_ck CHECK (charged_nano >= 0),
        input_tokens INTEGER,
        cached_input_tokens INTEGER,
        output_tokens INTEGER,
        reasoning_tokens INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        settled_at TIMESTAMPTZ,
        CONSTRAINT ai_provider_attempts_operation_uk UNIQUE (operation_id, attempt)
      )`);
      await query('CREATE INDEX ai_provider_attempts_report_idx ON ai_provider_attempts (agent, model, created_at)');
      await query(`CREATE TABLE ai_quota_usage (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX ai_quota_usage_user_idx ON ai_quota_usage (user_id, created_at)');
      // Las consultas de las últimas 24 h siguen contando: aplicar la migración no regala cuota.
      await query(`INSERT INTO ai_quota_usage (user_id, created_at)
        SELECT user_id, created_at FROM ai_interactions
        WHERE created_at >= now() - interval '24 hours' AND prompt_version <> 'sin-llamada'`);
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [rows] = await queryInterface.sequelize.query(
        'SELECT committed_nano::text AS committed FROM ai_budget WHERE id = 1',
        { transaction },
      );
      if (rows[0] && rows[0].committed !== '0') throw new Error('No se revierte: existe consumo de IA registrado.');
      for (const table of ['ai_quota_usage', 'ai_provider_attempts', 'ai_budget'])
        await queryInterface.sequelize.query(`DROP TABLE ${table}`, { transaction });
    });
  },
};
