module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE policy_benefits ADD COLUMN coverage_percent DECIMAL(5,2);
        ALTER TABLE policy_benefits ADD CONSTRAINT policy_benefits_coverage_percent_ck
          CHECK (coverage_percent IS NULL OR coverage_percent BETWEEN 0 AND 100);
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte evidencia contractual de cobertura');
  },
};
