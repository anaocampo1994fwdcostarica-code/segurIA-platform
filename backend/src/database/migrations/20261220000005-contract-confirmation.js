module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_contract_documents ADD COLUMN confirmation_page INTEGER;
        ALTER TABLE policy_contract_documents ADD COLUMN confirmation_quote VARCHAR(1000);
        ALTER TABLE policy_contract_documents ADD COLUMN confirmed_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT;
        ALTER TABLE policy_contract_documents ADD COLUMN confirmed_at TIMESTAMPTZ;
        ALTER TABLE policy_contract_documents ADD CONSTRAINT policy_contract_confirmation_ck CHECK
          ((confirmed_by_user_id IS NULL AND confirmed_at IS NULL AND confirmation_page IS NULL AND confirmation_quote IS NULL)
           OR (confirmed_by_user_id IS NOT NULL AND confirmed_at IS NOT NULL
               AND confirmation_page > 0 AND confirmation_quote IS NOT NULL));
        ALTER TABLE policy_benefits DROP CONSTRAINT policy_benefits_source_owner_fk;
        ALTER TABLE policy_benefits ADD CONSTRAINT policy_benefits_source_owner_fk FOREIGN KEY
          (source_contract_document_id, policy_id, owner_user_id)
          REFERENCES policy_contract_documents(id, policy_id, owner_user_id) ON DELETE CASCADE;
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte la confirmación contractual con datos');
  },
};
