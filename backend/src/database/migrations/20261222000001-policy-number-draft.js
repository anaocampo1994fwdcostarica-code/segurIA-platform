// Permite conservar una póliza y su documento antes de que el asegurado confirme el número.
// Los demás registros conservan su identificador cifrado; los índices únicos admiten NULL.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.changeColumn(
        'policies',
        'policy_number_encrypted',
        { type: Sequelize.TEXT, allowNull: true },
        { transaction },
      );
      await queryInterface.changeColumn(
        'policies',
        'policy_number_hash',
        { type: Sequelize.STRING(64), allowNull: true },
        { transaction },
      );
      await queryInterface.changeColumn(
        'policy_versions',
        'effective_from',
        { type: Sequelize.DATEONLY, allowNull: true },
        { transaction },
      );
    });
  },
  async down(queryInterface, Sequelize) {
    const [[row]] = await queryInterface.sequelize.query(
      'SELECT count(*)::int AS drafts FROM policies WHERE policy_number_encrypted IS NULL OR policy_number_hash IS NULL',
    );
    if (row.drafts > 0) throw new Error('No se puede revertir: hay pólizas borrador sin número confirmado');
    const [[versions]] = await queryInterface.sequelize.query(
      'SELECT count(*)::int AS undated FROM policy_versions WHERE effective_from IS NULL',
    );
    if (versions.undated > 0) throw new Error('No se puede revertir: hay versiones sin vigencia confirmada');
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.changeColumn(
        'policies',
        'policy_number_encrypted',
        { type: Sequelize.TEXT, allowNull: false },
        { transaction },
      );
      await queryInterface.changeColumn(
        'policies',
        'policy_number_hash',
        { type: Sequelize.STRING(64), allowNull: false },
        { transaction },
      );
      await queryInterface.changeColumn(
        'policy_versions',
        'effective_from',
        { type: Sequelize.DATEONLY, allowNull: false },
        { transaction },
      );
    });
  },
};
