module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('legal_document_versions', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      legal_document_id: { type: Sequelize.UUID, allowNull: false },
      version: { type: Sequelize.STRING(40), allowNull: false },
      content: { type: Sequelize.TEXT, allowNull: false },
      content_hash: { type: Sequelize.STRING(64), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'draft' },
      published_at: { type: Sequelize.DATE, allowNull: true },
      effective_from: { type: Sequelize.DATE, allowNull: false },
      effective_to: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });
    await queryInterface.addConstraint('legal_document_versions', {
      type: 'foreign key',
      fields: ['legal_document_id'],
      references: { table: 'legal_documents', field: 'id' },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
      name: 'legal_document_versions_document_fk',
    });
    await queryInterface.addConstraint('legal_document_versions', {
      type: 'unique',
      fields: ['legal_document_id', 'version'],
      name: 'legal_document_versions_version_uk',
    });
    await queryInterface.addConstraint('legal_document_versions', {
      type: 'check',
      fields: ['status'],
      where: { status: ['draft', 'published', 'superseded'] },
      name: 'legal_document_versions_status_ck',
    });
    await queryInterface.addConstraint('legal_document_versions', {
      type: 'check',
      fields: ['effective_from', 'effective_to'],
      where: Sequelize.literal('effective_to IS NULL OR effective_to > effective_from'),
      name: 'legal_document_versions_dates_ck',
    });
    await queryInterface.addIndex('legal_document_versions', ['legal_document_id', 'effective_from'], {
      name: 'legal_document_versions_document_dates_idx',
    });
    await queryInterface.addIndex('legal_document_versions', ['legal_document_id'], {
      name: 'legal_document_versions_one_published_idx',
      unique: true,
      where: { status: 'published' },
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('legal_document_versions');
  },
};
