// Refresh tokens opacos (ADR 0010): solo se guarda el SHA-256 (hex) del token.
// Cada rotación conserva el token anterior (rotated_at + replaced_by_id) para detectar
// reutilización; los registros no se eliminan al rotar.
//
// Orden de rotación dentro de UNA transacción (bloque B):
//   1. SELECT … FOR UPDATE de la sesión.
//   2. UPDATE del token vigente: rotated_at = now(), replaced_by_id = <uuid nuevo>.
//   3. INSERT del token nuevo con ese uuid.
// La FK replaced_by_id es DEFERRABLE INITIALLY DEFERRED para permitir el paso 2 antes del 3,
// y el índice único parcial garantiza que nunca haya dos tokens vigentes en la misma sesión.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'refresh_tokens',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          session_id: { type: Sequelize.UUID, allowNull: false },
          token_hash: { type: Sequelize.CHAR(64), allowNull: false },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          rotated_at: { type: Sequelize.DATE, allowNull: true },
          replaced_by_id: { type: Sequelize.UUID, allowNull: true },
        },
        { transaction },
      );
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'foreign key',
        fields: ['session_id'],
        references: { table: 'auth_sessions', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
        name: 'refresh_tokens_session_fk',
        transaction,
      });
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'unique',
        fields: ['token_hash'],
        name: 'refresh_tokens_hash_uk',
        transaction,
      });
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'check',
        fields: ['token_hash'],
        where: Sequelize.literal("token_hash ~ '^[0-9a-f]{64}$'"),
        name: 'refresh_tokens_hash_format_ck',
        transaction,
      });
      // (id, session_id) único: permite que el sucesor se refiera a la MISMA sesión.
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'unique',
        fields: ['id', 'session_id'],
        name: 'refresh_tokens_id_session_uk',
        transaction,
      });
      // Un token tiene como máximo un predecesor: la cadena de rotación no se ramifica.
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'unique',
        fields: ['replaced_by_id'],
        name: 'refresh_tokens_replaced_by_uk',
        transaction,
      });
      await queryInterface.sequelize.query(
        'ALTER TABLE refresh_tokens ADD CONSTRAINT refresh_tokens_successor_fk ' +
          'FOREIGN KEY (replaced_by_id, session_id) REFERENCES refresh_tokens (id, session_id) ' +
          'ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED',
        { transaction },
      );
      await queryInterface.addConstraint('refresh_tokens', {
        type: 'check',
        fields: ['rotated_at', 'replaced_by_id'],
        where: Sequelize.literal(
          '(rotated_at IS NULL) = (replaced_by_id IS NULL) AND ' +
            '(replaced_by_id IS NULL OR replaced_by_id <> id) AND ' +
            '(rotated_at IS NULL OR rotated_at >= created_at)',
        ),
        name: 'refresh_tokens_rotation_state_ck',
        transaction,
      });
      // Como máximo UN token vigente (sin rotar) por sesión.
      await queryInterface.addIndex('refresh_tokens', ['session_id'], {
        name: 'refresh_tokens_one_current_per_session_uk',
        unique: true,
        where: { rotated_at: null },
        transaction,
      });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('refresh_tokens');
  },
};
