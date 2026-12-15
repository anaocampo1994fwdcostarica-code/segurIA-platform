const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class BenefitUsage extends Model {}
  BenefitUsage.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      benefitId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: false },
      ownerUserId: { type: DataTypes.UUID, allowNull: false },
      clientKey: { type: DataTypes.UUID, allowNull: false },
      usedOn: { type: DataTypes.DATEONLY, allowNull: false },
      quantity: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      amountPaid: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: true },
      providerEncrypted: { type: DataTypes.TEXT, allowNull: true },
      notesEncrypted: { type: DataTypes.TEXT, allowNull: true },
      deletedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'BenefitUsage', tableName: 'benefit_usages', underscored: true, paranoid: false },
  );
  BenefitUsage.associate = (models) => {
    BenefitUsage.belongsTo(models.PolicyBenefit, { foreignKey: 'benefitId', as: 'benefit' });
  };
  return BenefitUsage;
};
