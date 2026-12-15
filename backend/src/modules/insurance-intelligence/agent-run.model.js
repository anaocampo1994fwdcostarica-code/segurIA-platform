const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AgentRun extends Model {}
  AgentRun.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      parentRunId: { type: DataTypes.UUID, allowNull: true },
      agent: { type: DataTypes.STRING(24), allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      policyVersionId: { type: DataTypes.UUID, allowNull: true },
      stopReason: { type: DataTypes.STRING(24), allowNull: false },
      errorCode: { type: DataTypes.STRING(40), allowNull: true },
      promptVersion: { type: DataTypes.STRING(40), allowNull: false },
      isSimulated: { type: DataTypes.BOOLEAN, allowNull: false },
      model: { type: DataTypes.STRING(60), allowNull: true },
      decisions: { type: DataTypes.SMALLINT, allowNull: false },
      toolCalls: { type: DataTypes.SMALLINT, allowNull: false },
      steps: { type: DataTypes.JSONB, allowNull: false },
      inputTokens: { type: DataTypes.INTEGER, allowNull: true },
      outputTokens: { type: DataTypes.INTEGER, allowNull: true },
      latencyMs: { type: DataTypes.INTEGER, allowNull: false },
    },
    { sequelize, modelName: 'AgentRun', tableName: 'agent_runs', underscored: true },
  );
  return AgentRun;
};
