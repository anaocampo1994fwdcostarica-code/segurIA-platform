module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_contract_documents
          ADD COLUMN affected_benefit_keys JSONB NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE policy_contract_documents ADD CONSTRAINT policy_contract_affected_benefits_ck
          CHECK (jsonb_typeof(affected_benefit_keys) = 'array');
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte el alcance de adendas con datos');
  },
};
