module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('user_consents', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      user_id: { type: Sequelize.UUID, allowNull: false },
      legal_document_version_id: { type: Sequelize.UUID, allowNull: false },
      purpose: { type: Sequelize.STRING(50), allowNull: false },
      decision: { type: Sequelize.STRING(20), allowNull: false },
      granted_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      revoked_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });
    await queryInterface.addConstraint('user_consents', {
      type: 'foreign key',
      fields: ['user_id'],
      references: { table: 'users', field: 'id' },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
      name: 'user_consents_user_fk',
    });
    await queryInterface.addConstraint('user_consents', {
      type: 'foreign key',
      fields: ['legal_document_version_id'],
      references: { table: 'legal_document_versions', field: 'id' },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
      name: 'user_consents_document_version_fk',
    });
    await queryInterface.addConstraint('user_consents', {
      type: 'check',
      fields: ['decision'],
      where: { decision: ['granted', 'revoked', 'presented'] },
      name: 'user_consents_decision_ck',
    });
    await queryInterface.addIndex('user_consents', ['user_id', 'purpose', 'granted_at'], {
      name: 'user_consents_user_purpose_idx',
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('user_consents');
  },
};
