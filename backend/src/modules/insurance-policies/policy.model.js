const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class Policy extends Model {}
  Policy.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      ownerUserId: { type: DataTypes.UUID, allowNull: false },
      insurerOrganizationId: { type: DataTypes.UUID, allowNull: true },
      insuranceProductId: { type: DataTypes.UUID, allowNull: true },
      policyType: { type: DataTypes.STRING(20), allowNull: false },
      policyNumberEncrypted: { type: DataTypes.TEXT, allowNull: false },
      policyNumberHash: { type: DataTypes.STRING(64), allowNull: false },
      startDate: { type: DataTypes.DATEONLY, allowNull: true },
      endDate: { type: DataTypes.DATEONLY, allowNull: true },
      renewalDate: { type: DataTypes.DATEONLY, allowNull: true },
      premiumAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: true },
      paymentFrequency: { type: DataTypes.STRING(20), allowNull: true },
      notes: { type: DataTypes.STRING(1000), allowNull: true },
    },
    { sequelize, modelName: 'Policy', tableName: 'policies', underscored: true },
  );
  Policy.associate = (models) => {
    Policy.hasMany(models.PolicyVersion, { foreignKey: 'policyId', as: 'versions' });
    Policy.hasMany(models.ClaimTracking, { foreignKey: 'policyId', as: 'claims' });
    Policy.hasMany(models.PersonalExpense, { foreignKey: 'policyId', as: 'expenses' });
    Policy.belongsTo(models.Organization, { foreignKey: 'insurerOrganizationId', as: 'insurer' });
  };
  return Policy;
};
