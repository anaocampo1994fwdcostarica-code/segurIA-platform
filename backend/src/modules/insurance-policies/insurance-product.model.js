const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class InsuranceProduct extends Model {}
  InsuranceProduct.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      policyType: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      productCode: { type: DataTypes.STRING(60), allowNull: false },
      categoryItemId: { type: DataTypes.UUID, allowNull: true },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, modelName: 'InsuranceProduct', tableName: 'insurance_products', underscored: true },
  );
  InsuranceProduct.associate = (models) =>
    InsuranceProduct.hasMany(models.ProductTermsVersion, { foreignKey: 'insuranceProductId', as: 'termsVersions' });
  return InsuranceProduct;
};
