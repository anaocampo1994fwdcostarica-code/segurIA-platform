// Sesiones autenticadas (ADR 0010). Una sesión es la "familia" de refresh tokens:
// revocarla invalida todos sus tokens. No guarda IP, user-agent ni huellas del dispositivo.
// La tarea 1.6 agregará la organización activa a esta misma tabla (un único sistema de sesiones).
const REVOKED_REASONS = ['logout', 'reuse', 'password_reset', 'expired', 'admin'];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'auth_sessions',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.UUID, allowNull: false },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          last_used_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          idle_expires_at: { type: Sequelize.DATE, allowNull: false },
          absolute_expires_at: { type: Sequelize.DATE, allowNull: false },
          revoked_at: { type: Sequelize.DATE, allowNull: true },
          revoked_reason: { type: Sequelize.STRING(20), allowNull: true },
        },
        { transaction },
      );
      await queryInterface.addConstraint('auth_sessions', {
        type: 'foreign key',
        fields: ['user_id'],
        references: { table: 'users', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
        name: 'auth_sessions_user_fk',
        transaction,
      });
      await queryInterface.addConstraint('auth_sessions', {
        type: 'check',
        fields: ['revoked_reason'],
        where: { revoked_reason: REVOKED_REASONS },
        name: 'auth_sessions_revoked_reason_ck',
        transaction,
      });
      // Revocada ⇔ tiene motivo: no puede existir una revocación sin causa ni una causa sin fecha.
      await queryInterface.addConstraint('auth_sessions', {
        type: 'check',
        fields: ['revoked_at', 'revoked_reason'],
        where: Sequelize.literal('(revoked_at IS NULL) = (revoked_reason IS NULL)'),
        name: 'auth_sessions_revocation_state_ck',
        transaction,
      });
      // Coherencia temporal: la inactividad nunca supera la caducidad absoluta.
      await queryInterface.addConstraint('auth_sessions', {
        type: 'check',
        fields: ['created_at', 'last_used_at', 'idle_expires_at', 'absolute_expires_at'],
        where: Sequelize.literal(
          'absolute_expires_at > created_at AND last_used_at >= created_at AND ' +
            'idle_expires_at > last_used_at AND idle_expires_at <= absolute_expires_at',
        ),
        name: 'auth_sessions_expiry_ck',
        transaction,
      });
      await queryInterface.addConstraint('auth_sessions', {
        type: 'check',
        fields: ['revoked_at', 'created_at'],
        where: Sequelize.literal('revoked_at IS NULL OR revoked_at >= created_at'),
        name: 'auth_sessions_revoked_after_creation_ck',
        transaction,
      });
      // Revocación masiva (logout global, restablecimiento) y consulta de sesiones vigentes.
      await queryInterface.addIndex('auth_sessions', ['user_id'], {
        name: 'auth_sessions_user_active_idx',
        where: { revoked_at: null },
        transaction,
      });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('auth_sessions');
  },
};
