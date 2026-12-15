// Una condición general puede ofrecer varios planes para el mismo beneficio.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_benefits DROP CONSTRAINT policy_benefits_source_key_uk;
        ALTER TABLE policy_benefits ADD CONSTRAINT policy_benefits_source_key_plan_uk
          UNIQUE (source_contract_document_id, benefit_key, plan);
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte el catálogo de opciones con datos');
  },
};
