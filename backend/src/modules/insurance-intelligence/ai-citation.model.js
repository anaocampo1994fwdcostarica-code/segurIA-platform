const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AiCitation extends Model {}
  AiCitation.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      aiInteractionId: { type: DataTypes.UUID, allowNull: false },
      extractedClauseId: { type: DataTypes.UUID, allowNull: true },
      knowledgeArticleId: { type: DataTypes.UUID, allowNull: true },
      sourceType: { type: DataTypes.STRING(24), allowNull: true },
      sourceId: { type: DataTypes.UUID, allowNull: true },
      quotedFragment: { type: DataTypes.STRING(500), allowNull: false },
    },
    { sequelize, modelName: 'AiCitation', tableName: 'ai_citations', underscored: true },
  );
  return AiCitation;
};
