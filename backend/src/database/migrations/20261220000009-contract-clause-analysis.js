module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_contract_clauses
          ADD COLUMN source_type VARCHAR(16) NOT NULL DEFAULT 'manual',
          ADD COLUMN analysis_run_id UUID,
          ADD CONSTRAINT policy_contract_clauses_source_type_ck
            CHECK (source_type IN ('manual', 'policy_reader')),
          ADD CONSTRAINT policy_contract_clauses_evidence_status_ck
            CHECK (evidence_status IN ('needs_review', 'literal_verified', 'rejected')),
          ADD CONSTRAINT policy_contract_clauses_analysis_run_ck
            CHECK ((source_type = 'manual' AND analysis_run_id IS NULL)
              OR (source_type = 'policy_reader' AND analysis_run_id IS NOT NULL))
      `,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `
        CREATE INDEX policy_contract_clauses_analysis_idx
          ON policy_contract_clauses (source_contract_document_id, evidence_status, source_type)
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte historial de análisis contractual');
  },
};
