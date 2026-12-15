// La supresión autorizada de una póliza o versión heredada elimina sus índices contractuales;
// el archivo original sigue sujeto a la política independiente de documentos.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_contract_documents DROP CONSTRAINT policy_contract_documents_legacy_version_id_fkey;
        ALTER TABLE policy_contract_documents ADD CONSTRAINT policy_contract_documents_legacy_version_id_fkey
          FOREIGN KEY (legacy_version_id) REFERENCES policy_versions(id) ON DELETE CASCADE;
        ALTER TABLE policy_contract_documents DROP CONSTRAINT policy_contract_documents_policy_owner_fk;
        ALTER TABLE policy_contract_documents ADD CONSTRAINT policy_contract_documents_policy_owner_fk
          FOREIGN KEY (policy_id, owner_user_id) REFERENCES policies(id, owner_user_id) ON DELETE CASCADE;
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte una política de supresión con datos');
  },
};
