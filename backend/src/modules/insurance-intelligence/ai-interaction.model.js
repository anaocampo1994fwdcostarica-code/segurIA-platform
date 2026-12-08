const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AiInteraction extends Model {}
  AiInteraction.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      agent: { type: DataTypes.STRING(24), allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      policyVersionId: { type: DataTypes.UUID, allowNull: true },
      promptVersion: { type: DataTypes.STRING(40), allowNull: false },
      status: { type: DataTypes.STRING(24), allowNull: false },
      isSimulated: { type: DataTypes.BOOLEAN, allowNull: false },
      model: { type: DataTypes.STRING(60), allowNull: true },
      inputTokens: { type: DataTypes.INTEGER, allowNull: true },
      outputTokens: { type: DataTypes.INTEGER, allowNull: true },
      latencyMs: { type: DataTypes.INTEGER, allowNull: true },
      errorCode: { type: DataTypes.STRING(40), allowNull: true },
      resultEncrypted: { type: DataTypes.TEXT, allowNull: true },
    },
    { sequelize, modelName: 'AiInteraction', tableName: 'ai_interactions', underscored: true },
  );
  return AiInteraction;
};
