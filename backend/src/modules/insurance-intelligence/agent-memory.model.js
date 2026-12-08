const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AgentMemory extends Model {}
  AgentMemory.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      agent: { type: DataTypes.STRING(24), allowNull: false },
      memoryType: { type: DataTypes.STRING(12), allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      policyVersionId: { type: DataTypes.UUID, allowNull: true },
      claimTrackingId: { type: DataTypes.UUID, allowNull: true },
      conversationId: { type: DataTypes.UUID, allowNull: true },
      runId: { type: DataTypes.UUID, allowNull: true },
      contentEncrypted: { type: DataTypes.TEXT, allowNull: false },
      sourceFingerprint: { type: DataTypes.STRING(64), allowNull: false },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      invalidatedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'AgentMemory', tableName: 'agent_memories', underscored: true },
  );
  return AgentMemory;
};
