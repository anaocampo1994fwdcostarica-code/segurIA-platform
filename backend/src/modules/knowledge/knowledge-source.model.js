const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class KnowledgeSource extends Model {}
  KnowledgeSource.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      name: { type: DataTypes.STRING(160), allowNull: false },
      publisher: { type: DataTypes.STRING(160), allowNull: false },
      referenceUrl: { type: DataTypes.STRING(300), allowNull: true },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      verifiedAt: { type: DataTypes.DATE, allowNull: false },
      verifiedBy: { type: DataTypes.UUID, allowNull: true },
    },
    { sequelize, modelName: 'KnowledgeSource', tableName: 'knowledge_sources', underscored: true },
  );
  return KnowledgeSource;
};
