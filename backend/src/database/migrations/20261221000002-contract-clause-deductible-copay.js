// PolicyReader identifica deducibles y copagos: las cláusulas contractuales deben admitirlos.
// Solo amplía el CHECK, así que las filas anteriores siguen siendo válidas.
const BASE = `'coverage','exclusion','exception','requirement','waiting_period','territorial_restriction',
  'special_condition','network_condition','definition','procedure','limit','sublimit'`;

const replaceCheck = (types) => `
  ALTER TABLE policy_contract_clauses
    DROP CONSTRAINT policy_contract_clauses_clause_type_check,
    ADD CONSTRAINT policy_contract_clauses_clause_type_check CHECK (clause_type IN (${types}))`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(replaceCheck(`${BASE},'deductible','copay'`));
  },
  async down(queryInterface) {
    const [[{ total }]] = await queryInterface.sequelize.query(
      "SELECT count(*)::int AS total FROM policy_contract_clauses WHERE clause_type IN ('deductible','copay')",
    );
    if (total > 0) throw new Error('Existen cláusulas de deducible o copago: no se revierte para no perderlas.');
    await queryInterface.sequelize.query(replaceCheck(BASE));
  },
};
