// Tarea 1.7: registro de solicitudes de derechos del titular (Ley 8968; alcance preliminar).
// Minimización: solo tipo, estado y fechas. Sin texto libre, documentos ni datos sensibles.
// - Una sola solicitud abierta (received / in_review) por usuario y tipo (índice único parcial).
// - FK RESTRICT: la evidencia no se borra por accidente. handled_by_user_id identifica a quien
//   cambió el estado (trazabilidad mínima); nunca ejecuta eliminaciones automáticas.
// Reversible: down elimina exactamente lo que crea up.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'privacy_requests',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.UUID, allowNull: false },
          request_type: { type: Sequelize.STRING(30), allowNull: false },
          status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'received' },
          handled_by_user_id: { type: Sequelize.UUID, allowNull: true },
          resolved_at: { type: Sequelize.DATE, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('privacy_requests', {
        type: 'check',
        fields: ['request_type'],
        where: { request_type: ['access', 'rectification', 'export', 'deletion', 'consent_revocation'] },
        name: 'privacy_requests_type_ck',
        transaction,
      });
      await queryInterface.addConstraint('privacy_requests', {
        type: 'check',
        fields: ['status'],
        where: { status: ['received', 'in_review', 'completed', 'rejected', 'cancelled'] },
        name: 'privacy_requests_status_ck',
        transaction,
      });
      for (const [field, name] of [
        ['user_id', 'privacy_requests_user_fk'],
        ['handled_by_user_id', 'privacy_requests_handled_by_fk'],
      ]) {
        await queryInterface.addConstraint('privacy_requests', {
          type: 'foreign key',
          fields: [field],
          references: { table: 'users', field: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
          name,
          transaction,
        });
      }
      await queryInterface.addIndex('privacy_requests', ['user_id', 'request_type'], {
        name: 'privacy_requests_open_uk',
        unique: true,
        where: { status: ['received', 'in_review'] },
        transaction,
      });
      await queryInterface.addIndex('privacy_requests', ['status', 'created_at'], {
        name: 'privacy_requests_status_idx',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('privacy_requests');
  },
};
