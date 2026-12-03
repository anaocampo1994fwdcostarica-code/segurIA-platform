module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('email_verification_tokens', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      user_id: { type: Sequelize.UUID, allowNull: false },
      token_hash: { type: Sequelize.STRING(64), allowNull: false },
      expires_at: { type: Sequelize.DATE, allowNull: false },
      used_at: { type: Sequelize.DATE, allowNull: true },
      invalidated_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });
    await queryInterface.addConstraint('email_verification_tokens', {
      type: 'foreign key',
      fields: ['user_id'],
      references: { table: 'users', field: 'id' },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
      name: 'email_verification_tokens_user_fk',
    });
    await queryInterface.addConstraint('email_verification_tokens', {
      type: 'unique',
      fields: ['token_hash'],
      name: 'email_verification_tokens_hash_uk',
    });
    await queryInterface.addConstraint('email_verification_tokens', {
      type: 'check',
      fields: ['expires_at'],
      where: Sequelize.literal('expires_at > created_at'),
      name: 'email_verification_tokens_expiry_ck',
    });
    await queryInterface.addIndex('email_verification_tokens', ['user_id', 'expires_at'], {
      name: 'email_verification_tokens_user_expiry_idx',
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('email_verification_tokens');
  },
};
