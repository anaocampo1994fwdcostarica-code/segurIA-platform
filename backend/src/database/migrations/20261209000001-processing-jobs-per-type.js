// Fase 3: un documento puede tener un trabajo de extracción y otro de lectura con IA.
// Antes la unicidad era solo por documento. down elimina los trabajos de lectura.
const run = (queryInterface, statements) =>
  queryInterface.sequelize.transaction(async (transaction) => {
    for (const sql of statements) await queryInterface.sequelize.query(sql, { transaction });
  });

module.exports = {
  up: (queryInterface) =>
    run(queryInterface, [
      'ALTER TABLE document_processing_jobs DROP CONSTRAINT document_processing_jobs_document_id_key',
      'ALTER TABLE document_processing_jobs ADD CONSTRAINT document_jobs_document_type_uk UNIQUE (document_id, job_type)',
    ]),
  down: (queryInterface) =>
    run(queryInterface, [
      "DELETE FROM document_processing_jobs WHERE job_type = 'policy_reading'",
      'ALTER TABLE document_processing_jobs DROP CONSTRAINT document_jobs_document_type_uk',
      'ALTER TABLE document_processing_jobs ADD CONSTRAINT document_processing_jobs_document_id_key UNIQUE (document_id)',
    ]),
};
