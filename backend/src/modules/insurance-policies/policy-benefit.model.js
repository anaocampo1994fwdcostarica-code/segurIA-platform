const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class PolicyBenefit extends Model {}
  PolicyBenefit.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      policyId: { type: DataTypes.UUID, allowNull: false },
      ownerUserId: { type: DataTypes.UUID, allowNull: false },
      sourceContractDocumentId: { type: DataTypes.UUID, allowNull: false },
      benefitKey: { type: DataTypes.STRING(100), allowNull: false },
      name: { type: DataTypes.STRING(200), allowNull: false },
      service: { type: DataTypes.STRING(160), allowNull: true },
      plan: { type: DataTypes.STRING(100), allowNull: true },
      selectionState: { type: DataTypes.STRING(24), allowNull: false },
      limitAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
      sublimitAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: true },
      unit: { type: DataTypes.STRING(40), allowNull: true },
      frequency: { type: DataTypes.STRING(80), allowNull: true },
      deductibleAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
      copayAmount: { type: DataTypes.DECIMAL(16, 2), allowNull: true },
      coinsurancePercent: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
      coveragePercent: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: true },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      sourcePage: { type: DataTypes.INTEGER, allowNull: false },
      sourceQuote: { type: DataTypes.STRING(1000), allowNull: false },
      evidenceStatus: { type: DataTypes.STRING(24), allowNull: false },
      recordedByUserId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'PolicyBenefit', tableName: 'policy_benefits', underscored: true },
  );
  PolicyBenefit.associate = (models) => {
    PolicyBenefit.belongsTo(models.PolicyContractDocument, {
      foreignKey: 'sourceContractDocumentId',
      as: 'sourceDocument',
    });
  };
  return PolicyBenefit;
};
