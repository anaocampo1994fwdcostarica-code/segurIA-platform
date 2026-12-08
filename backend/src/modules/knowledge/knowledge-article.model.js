const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class KnowledgeArticle extends Model {}
  KnowledgeArticle.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      seriesId: { type: DataTypes.UUID, allowNull: false },
      versionNumber: { type: DataTypes.INTEGER, allowNull: false },
      title: { type: DataTypes.STRING(160), allowNull: false },
      content: { type: DataTypes.TEXT, allowNull: false },
      articleType: { type: DataTypes.STRING(16), allowNull: false },
      visibility: { type: DataTypes.STRING(24), allowNull: false },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      policyType: { type: DataTypes.STRING(20), allowNull: true },
      sourceId: { type: DataTypes.UUID, allowNull: false },
      verifiedAt: { type: DataTypes.DATE, allowNull: true },
      status: { type: DataTypes.STRING(16), allowNull: false },
    },
    { sequelize, modelName: 'KnowledgeArticle', tableName: 'knowledge_articles', underscored: true },
  );
  KnowledgeArticle.associate = (models) =>
    KnowledgeArticle.belongsTo(models.KnowledgeSource, { foreignKey: 'sourceId', as: 'source' });
  return KnowledgeArticle;
};
