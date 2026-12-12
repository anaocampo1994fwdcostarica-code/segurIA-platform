// Versiones de los PDF consolidados de «Mis documentos». Solo aditiva: cada consolidado existente
// queda como versión 1 de su propia serie. No toca expedientes de reembolso ni documentos.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(
        `ALTER TABLE document_consolidations
           ADD COLUMN series_id UUID NOT NULL DEFAULT gen_random_uuid(),
           ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1
             CONSTRAINT document_consolidations_version_ck CHECK (version_number > 0),
           ADD CONSTRAINT document_consolidations_series_version_uk UNIQUE (user_id, series_id, version_number)`,
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const [later] = await query('SELECT 1 FROM document_consolidations WHERE version_number > 1 LIMIT 1');
      if (later.length) throw new Error('No se revierte: hay consolidados con más de una versión');
      await query(
        `ALTER TABLE document_consolidations
           DROP CONSTRAINT document_consolidations_series_version_uk,
           DROP COLUMN series_id,
           DROP COLUMN version_number`,
      );
    });
  },
};
