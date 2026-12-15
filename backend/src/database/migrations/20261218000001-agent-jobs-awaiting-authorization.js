// Control de consumo real (ADR 0035): un trabajo que no puede ejecutarse porque la IA real no está
// autorizada queda 'queued' (o 'skipped' si se pidió en línea) con motivo AWAITING_AUTHORIZATION.
// Reversible: `down` retira el motivo de las filas que lo usan antes de restaurar la restricción.
const PREVIOUS = [
  'CONSENT_REQUIRED',
  'CONSENT_REVOKED',
  'QUOTA',
  'AUTO_LIMIT',
  'BUDGET',
  'NO_SOURCES',
  'NO_DATA',
  'NO_REQUIREMENTS',
  'NOT_CONFIRMED',
  'TERMINAL_STATE',
  'RESULT_CURRENT',
  'AI_DISABLED',
];
const list = (values) => values.map((value) => `'${value}'`).join(',');
const constraint = (values) =>
  `ALTER TABLE agent_jobs ADD CONSTRAINT agent_jobs_skip_ck CHECK (skip_reason IN (${list(values)}))`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('ALTER TABLE agent_jobs DROP CONSTRAINT agent_jobs_skip_ck');
      await query(constraint([...PREVIOUS, 'AWAITING_AUTHORIZATION']));
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      // Los aparcados en cola vuelven a ser trabajos pendientes; los omitidos conservan un motivo válido.
      await query(
        "UPDATE agent_jobs SET skip_reason = NULL WHERE skip_reason = 'AWAITING_AUTHORIZATION' AND status <> 'skipped'",
      );
      await query("UPDATE agent_jobs SET skip_reason = 'AI_DISABLED' WHERE skip_reason = 'AWAITING_AUTHORIZATION'");
      await query('ALTER TABLE agent_jobs DROP CONSTRAINT agent_jobs_skip_ck');
      await query(constraint(PREVIOUS));
    });
  },
};
