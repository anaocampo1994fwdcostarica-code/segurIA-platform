module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        CREATE TABLE policy_contract_clauses (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          policy_id UUID NOT NULL,
          owner_user_id UUID NOT NULL,
          source_contract_document_id UUID NOT NULL,
          clause_key VARCHAR(100) NOT NULL,
          clause_type VARCHAR(32) NOT NULL CHECK (clause_type IN
            ('coverage','exclusion','exception','requirement','waiting_period','territorial_restriction',
             'special_condition','network_condition','definition','procedure','limit','sublimit')),
          title VARCHAR(200) NOT NULL,
          section_ref VARCHAR(120),
          source_page INTEGER NOT NULL CHECK (source_page > 0),
          source_quote VARCHAR(1000) NOT NULL,
          effective_from DATE,
          effective_to DATE,
          evidence_status VARCHAR(24) NOT NULL DEFAULT 'literal_verified',
          recorded_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT policy_contract_clauses_source_owner_fk FOREIGN KEY
            (source_contract_document_id, policy_id, owner_user_id)
            REFERENCES policy_contract_documents(id, policy_id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT policy_contract_clauses_dates_ck CHECK
            (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from),
          CONSTRAINT policy_contract_clauses_unique_source_quote_uk UNIQUE
            (source_contract_document_id, clause_key, source_page, source_quote)
        );
        CREATE INDEX policy_contract_clauses_policy_key_idx ON policy_contract_clauses (policy_id, clause_key);
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte evidencia contractual');
  },
};
