module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE assistance_providers
          ADD COLUMN policy_type VARCHAR(16),
          ADD COLUMN details JSONB NOT NULL DEFAULT '{}'::jsonb,
          ADD CONSTRAINT assistance_provider_policy_type_ck
            CHECK (policy_type IS NULL OR policy_type IN ('medical','auto','life','travel','home')),
          ADD CONSTRAINT assistance_provider_details_ck CHECK (jsonb_typeof(details) = 'object')
      `,
        { transaction },
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `ALTER TABLE assistance_providers DROP COLUMN details, DROP COLUMN policy_type`,
        { transaction },
      );
    });
  },
};
