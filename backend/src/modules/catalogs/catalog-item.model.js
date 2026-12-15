const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class CatalogItem extends Model {}
  CatalogItem.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      catalogCode: { type: DataTypes.STRING(32), allowNull: false },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      parentId: { type: DataTypes.UUID, allowNull: true },
      code: { type: DataTypes.STRING(40), allowNull: false },
      label: { type: DataTypes.STRING(200), allowNull: false },
      value: { type: DataTypes.TEXT, allowNull: true },
      sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      sourceName: { type: DataTypes.STRING(160), allowNull: true },
      sourceUrl: { type: DataTypes.STRING(500), allowNull: true },
      sourceUpdatedAt: { type: DataTypes.DATEONLY, allowNull: true },
      createdBy: { type: DataTypes.UUID, allowNull: true },
      updatedBy: { type: DataTypes.UUID, allowNull: true },
    },
    { sequelize, modelName: 'CatalogItem', tableName: 'catalog_items', underscored: true },
  );
  return CatalogItem;
};
