// Fase 3: cláusulas estructuradas por PolicyReader. Solo fragmentos literales (ya redactados)
// con su página; el texto completo del PDF no se persiste (ADR 0021).
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE extracted_clauses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        policy_version_id UUID NOT NULL REFERENCES policy_versions(id) ON DELETE CASCADE,
        clause_type VARCHAR(20) NOT NULL CONSTRAINT extracted_clauses_type_ck CHECK (clause_type IN
          ('coverage','exclusion','deductible','copay','limit','requirement','waiting_period')),
        section_ref VARCHAR(120),
        page_number INTEGER NOT NULL CONSTRAINT extracted_clauses_page_ck CHECK (page_number > 0),
        title VARCHAR(200) NOT NULL,
        extracted_value TEXT NOT NULL,
        amount NUMERIC(14,2) CONSTRAINT extracted_clauses_amount_ck CHECK (amount IS NULL OR amount >= 0),
        currency VARCHAR(3) CONSTRAINT extracted_clauses_currency_ck CHECK (currency IS NULL OR currency IN ('CRC','USD')),
        confirmed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query(
        'CREATE INDEX extracted_clauses_version_type_idx ON extracted_clauses (policy_version_id, clause_type)',
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP TABLE extracted_clauses');
  },
};
