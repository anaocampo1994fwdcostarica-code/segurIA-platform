module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        CREATE UNIQUE INDEX policy_contract_documents_id_policy_owner_uk
          ON policy_contract_documents (id, policy_id, owner_user_id);
        CREATE TABLE policy_benefits (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          policy_id UUID NOT NULL,
          owner_user_id UUID NOT NULL,
          source_contract_document_id UUID NOT NULL,
          benefit_key VARCHAR(100) NOT NULL,
          name VARCHAR(200) NOT NULL,
          service VARCHAR(160),
          plan VARCHAR(100),
          selection_state VARCHAR(24) NOT NULL CHECK (selection_state IN
            ('offered','selected','contracted','not_contracted','unknown')),
          limit_amount DECIMAL(16,2),
          sublimit_amount DECIMAL(16,2),
          currency CHAR(3),
          unit VARCHAR(40),
          frequency VARCHAR(80),
          deductible_amount DECIMAL(16,2),
          copay_amount DECIMAL(16,2),
          coinsurance_percent DECIMAL(5,2),
          effective_from DATE,
          effective_to DATE,
          source_page INTEGER NOT NULL CHECK (source_page > 0),
          source_quote VARCHAR(1000) NOT NULL,
          evidence_status VARCHAR(24) NOT NULL DEFAULT 'literal_verified',
          recorded_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT policy_benefits_source_owner_fk FOREIGN KEY
            (source_contract_document_id, policy_id, owner_user_id)
            REFERENCES policy_contract_documents(id, policy_id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT policy_benefits_dates_ck CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from),
          CONSTRAINT policy_benefits_amounts_ck CHECK (
            (limit_amount IS NULL OR limit_amount >= 0) AND
            (sublimit_amount IS NULL OR sublimit_amount >= 0) AND
            (deductible_amount IS NULL OR deductible_amount >= 0) AND
            (copay_amount IS NULL OR copay_amount >= 0) AND
            (coinsurance_percent IS NULL OR coinsurance_percent BETWEEN 0 AND 100)),
          CONSTRAINT policy_benefits_source_key_uk UNIQUE (source_contract_document_id, benefit_key)
        );
        CREATE INDEX policy_benefits_policy_key_idx ON policy_benefits (policy_id, benefit_key);
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte evidencia de beneficios');
  },
};
