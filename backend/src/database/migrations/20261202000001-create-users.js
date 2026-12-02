module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('users', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      email: { type: Sequelize.STRING(320), allowNull: false },
      full_name: { type: Sequelize.STRING(150), allowNull: false },
      password_hash: { type: Sequelize.STRING(60), allowNull: false },
      role: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'insured' },
      status: { type: Sequelize.STRING(40), allowNull: false, defaultValue: 'pending_email_verification' },
      email_verified_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });
    await queryInterface.addConstraint('users', { type: 'unique', fields: ['email'], name: 'users_email_uk' });
    await queryInterface.addConstraint('users', {
      type: 'check',
      fields: ['role'],
      where: { role: ['insured', 'insurer_manager', 'platform_admin'] },
      name: 'users_role_ck',
    });
    await queryInterface.addConstraint('users', {
      type: 'check',
      fields: ['status'],
      where: { status: ['pending_email_verification', 'active', 'suspended', 'locked', 'pending_deletion'] },
      name: 'users_status_ck',
    });
    await queryInterface.addConstraint('users', {
      type: 'check',
      fields: ['status', 'email_verified_at'],
      where: Sequelize.literal(
        "(status = 'pending_email_verification' AND email_verified_at IS NULL) OR (status <> 'pending_email_verification' AND email_verified_at IS NOT NULL)",
      ),
      name: 'users_verification_state_ck',
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('users');
  },
};
