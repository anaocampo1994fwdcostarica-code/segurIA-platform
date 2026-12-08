// Amplía el catálogo de trazabilidad sin reescribir migraciones históricas.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query('ALTER TABLE ai_interactions DROP CONSTRAINT ai_interactions_agent_ck');
    await queryInterface.sequelize.query(`ALTER TABLE ai_interactions ADD CONSTRAINT ai_interactions_agent_ck
      CHECK (agent IN ('policy_reader','coverage_ai','exclusion_ai','cost_advisor','document_check','seguro_chat','claim_assistant','financial_insights'))`);
  },
  async down(queryInterface) {
    const [rows] = await queryInterface.sequelize.query(`SELECT count(*)::int AS count FROM ai_interactions
      WHERE agent IN ('claim_assistant','financial_insights')`);
    if (rows[0].count > 0) throw new Error('No se revierte: existen interacciones de agentes de fases 5 o 6.');
    await queryInterface.sequelize.query('ALTER TABLE ai_interactions DROP CONSTRAINT ai_interactions_agent_ck');
    await queryInterface.sequelize.query(`ALTER TABLE ai_interactions ADD CONSTRAINT ai_interactions_agent_ck
      CHECK (agent IN ('policy_reader','coverage_ai','exclusion_ai','cost_advisor','document_check','seguro_chat'))`);
  },
};
