// Tarea 1.6: pertenencia de gestores de aseguradora a su organización (arquitectura §9.2).
// - user_id ÚNICO: un gestor pertenece a una sola organización. Los asegurados no tienen fila
//   (alcance multiaseguradora: su relación con aseguradoras se modela en sus pólizas).
// - Que solo los insurer_manager tengan membresía lo garantiza el service dentro de una
//   transacción con bloqueo de fila (no se usan triggers: el rol de aplicación no recibe EXECUTE
//   sobre funciones por defecto en demo).
// - FK RESTRICT: no se borra una organización ni un usuario con membresía por accidente.
// Reversible: down elimina exactamente lo que crea up.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'organization_memberships',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.UUID, allowNull: false },
          organization_id: { type: Sequelize.UUID, allowNull: false },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('organization_memberships', {
        type: 'unique',
        fields: ['user_id'],
        name: 'organization_memberships_user_uk',
        transaction,
      });
      await queryInterface.addConstraint('organization_memberships', {
        type: 'foreign key',
        fields: ['user_id'],
        references: { table: 'users', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'organization_memberships_user_fk',
        transaction,
      });
      await queryInterface.addConstraint('organization_memberships', {
        type: 'foreign key',
        fields: ['organization_id'],
        references: { table: 'organizations', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'organization_memberships_organization_fk',
        transaction,
      });
      await queryInterface.addIndex('organization_memberships', ['organization_id'], {
        name: 'organization_memberships_organization_idx',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('organization_memberships');
  },
};
