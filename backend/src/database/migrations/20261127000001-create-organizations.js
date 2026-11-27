// Crea la tabla organizations (aseguradoras). Reversible: down elimina exactamente lo que crea up.
// gen_random_uuid() es nativo desde PostgreSQL 13: no requiere la extensión pgcrypto.

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('organizations', {
      id: {
        type: Sequelize.UUID,
        primaryKey: true,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      },
      name: { type: Sequelize.STRING(150), allowNull: false },
      legal_id: { type: Sequelize.STRING(30), allowNull: false },
      is_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
    });

    await queryInterface.addConstraint('organizations', {
      type: 'unique',
      fields: ['legal_id'],
      name: 'organizations_legal_id_uk',
    });
    await queryInterface.addConstraint('organizations', {
      type: 'check',
      fields: ['name'],
      where: Sequelize.literal("char_length(btrim(name)) >= 2"),
      name: 'organizations_name_not_blank_ck',
    });
    await queryInterface.addConstraint('organizations', {
      type: 'check',
      fields: ['legal_id'],
      where: Sequelize.literal("char_length(btrim(legal_id)) >= 1"),
      name: 'organizations_legal_id_not_blank_ck',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('organizations');
  },
};
