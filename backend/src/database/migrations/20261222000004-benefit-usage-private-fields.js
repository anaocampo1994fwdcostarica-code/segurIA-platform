module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE benefit_usages ADD COLUMN provider_encrypted TEXT;
        ALTER TABLE benefit_usages ADD COLUMN notes_encrypted TEXT;
        ALTER TABLE benefit_usages DROP COLUMN provider;
        ALTER TABLE benefit_usages DROP COLUMN notes;
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte el cifrado de datos personales');
  },
};
