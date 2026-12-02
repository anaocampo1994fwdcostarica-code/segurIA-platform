module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('legal_documents', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      document_type: { type: Sequelize.STRING(50), allowNull: false },
      slug: { type: Sequelize.STRING(120), allowNull: false },
      audience: { type: Sequelize.STRING(50), allowNull: false, defaultValue: 'registration' },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'draft' },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });
    await queryInterface.addConstraint('legal_documents', {
      type: 'unique',
      fields: ['slug'],
      name: 'legal_documents_slug_uk',
    });
    await queryInterface.addConstraint('legal_documents', {
      type: 'check',
      fields: ['status'],
      where: { status: ['draft', 'published', 'archived'] },
      name: 'legal_documents_status_ck',
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('legal_documents');
  },
};
