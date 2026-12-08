// Tokens de recuperación de contraseña (ADR 0010): mismo patrón que la verificación de correo.
// Solo se guarda el SHA-256 (hex); un token se usa o se invalida, nunca ambas cosas.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'password_reset_tokens',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.UUID, allowNull: false },
          token_hash: { type: Sequelize.CHAR(64), allowNull: false },
          expires_at: { type: Sequelize.DATE, allowNull: false },
          used_at: { type: Sequelize.DATE, allowNull: true },
          invalidated_at: { type: Sequelize.DATE, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('password_reset_tokens', {
        type: 'foreign key',
        fields: ['user_id'],
        references: { table: 'users', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
        name: 'password_reset_tokens_user_fk',
        transaction,
      });
      await queryInterface.addConstraint('password_reset_tokens', {
        type: 'unique',
        fields: ['token_hash'],
        name: 'password_reset_tokens_hash_uk',
        transaction,
      });
      await queryInterface.addConstraint('password_reset_tokens', {
        type: 'check',
        fields: ['token_hash'],
        where: Sequelize.literal("token_hash ~ '^[0-9a-f]{64}$'"),
        name: 'password_reset_tokens_hash_format_ck',
        transaction,
      });
      await queryInterface.addConstraint('password_reset_tokens', {
        type: 'check',
        fields: ['created_at', 'expires_at', 'used_at', 'invalidated_at'],
        where: Sequelize.literal(
          "expires_at > created_at AND expires_at <= created_at + interval '30 minutes' AND " +
            'NOT (used_at IS NOT NULL AND invalidated_at IS NOT NULL) AND ' +
            '(used_at IS NULL OR (used_at >= created_at AND used_at <= expires_at)) AND ' +
            '(invalidated_at IS NULL OR invalidated_at >= created_at)',
        ),
        name: 'password_reset_tokens_state_ck',
        transaction,
      });
      // Como máximo UN token utilizable por usuario: emitir uno nuevo exige invalidar el anterior.
      await queryInterface.addIndex('password_reset_tokens', ['user_id'], {
        name: 'password_reset_tokens_one_active_per_user_uk',
        unique: true,
        where: { used_at: null, invalidated_at: null },
        transaction,
      });
      await queryInterface.addIndex('password_reset_tokens', ['user_id', 'created_at'], {
        name: 'password_reset_tokens_user_created_idx',
        transaction,
      });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('password_reset_tokens');
  },
};
