const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class ProductTermsVersion extends Model {}
  ProductTermsVersion.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      insuranceProductId: { type: DataTypes.UUID, allowNull: false },
      versionNumber: { type: DataTypes.INTEGER, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
    },
    { sequelize, modelName: 'ProductTermsVersion', tableName: 'product_terms_versions', underscored: true },
  );
  ProductTermsVersion.associate = (models) => {
    ProductTermsVersion.belongsTo(models.InsuranceProduct, { foreignKey: 'insuranceProductId', as: 'product' });
    ProductTermsVersion.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  };
  return ProductTermsVersion;
};
