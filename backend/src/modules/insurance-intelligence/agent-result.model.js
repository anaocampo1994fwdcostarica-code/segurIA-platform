const { DataTypes, Model } = require('sequelize');

// Índice de resultados vigentes (ADR 0034). El contenido cifrado y las citas viven en ai_interactions.
module.exports = (sequelize) => {
  class AgentResult extends Model {}
  AgentResult.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      agent: { type: DataTypes.STRING(24), allowNull: false },
      subjectType: { type: DataTypes.STRING(20), allowNull: false },
      subjectId: { type: DataTypes.UUID, allowNull: true },
      subjectKey: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '' },
      resultKey: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'current' },
      policyId: { type: DataTypes.UUID, allowNull: true },
      policyVersionId: { type: DataTypes.UUID, allowNull: true },
      interactionId: { type: DataTypes.UUID, allowNull: false },
      jobId: { type: DataTypes.UUID, allowNull: true },
      agentVersion: { type: DataTypes.STRING(40), allowNull: false },
      inputHash: { type: DataTypes.CHAR(64), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
      mode: { type: DataTypes.STRING(10), allowNull: false },
      supersededAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'AgentResult', tableName: 'agent_results', underscored: true, updatedAt: false },
  );
  return AgentResult;
};
