// ADR 0033: versionado de cláusulas. Un reanálisis ya no sustituye las cláusulas confirmadas:
// las nuevas quedan pendientes y, al confirmarlas, las anteriores pasan a «sustituidas» (se
// conservan, para que las citas de respuestas anteriores sigan resolviendo a su cláusula).
//   vigente    = confirmed_at IS NOT NULL AND superseded_at IS NULL  (lo único que consultan Copilot y agentes)
//   pendiente  = confirmed_at IS NULL     AND superseded_at IS NULL  (resultado en revisión)
//   sustituida = superseded_at IS NOT NULL                           (histórico; solo se borra con la baja de cuenta)
// Reversible sin pérdida: `down` se detiene si ya existe histórico o un reanálisis pendiente.
const run = (queryInterface, statements) =>
  queryInterface.sequelize.transaction(async (transaction) => {
    for (const sql of statements) await queryInterface.sequelize.query(sql, { transaction });
  });

module.exports = {
  up: (queryInterface) =>
    run(queryInterface, [
      'ALTER TABLE extracted_clauses ADD COLUMN superseded_at TIMESTAMPTZ',
      // Solo lo que estuvo confirmado puede quedar sustituido (un resultado pendiente se reemplaza, no se archiva).
      `ALTER TABLE extracted_clauses ADD CONSTRAINT extracted_clauses_superseded_ck
         CHECK (superseded_at IS NULL OR confirmed_at IS NOT NULL)`,
      `CREATE INDEX extracted_clauses_active_idx ON extracted_clauses (policy_version_id, clause_type)
         WHERE superseded_at IS NULL`,
    ]),

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      // El modelo anterior admite una sola serie por versión. Si ya hay histórico (cláusulas
      // sustituidas) o un reanálisis pendiente junto a lo vigente, el rollback se detiene para no
      // perder datos: hay que confirmar o descartar el pendiente y resolver el histórico antes.
      const [blocking] = await query(`SELECT 1 FROM extracted_clauses c WHERE c.superseded_at IS NOT NULL
        OR (c.confirmed_at IS NULL AND EXISTS (SELECT 1 FROM extracted_clauses v
          WHERE v.policy_version_id = c.policy_version_id AND v.confirmed_at IS NOT NULL)) LIMIT 1`);
      if (blocking.length > 0)
        throw new Error('No se puede revertir: hay cláusulas sustituidas o un reanálisis pendiente de confirmar');
      await query('DROP INDEX extracted_clauses_active_idx');
      await query('ALTER TABLE extracted_clauses DROP CONSTRAINT extracted_clauses_superseded_ck');
      await query('ALTER TABLE extracted_clauses DROP COLUMN superseded_at');
    });
  },
};
