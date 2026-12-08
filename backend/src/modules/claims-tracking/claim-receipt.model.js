const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class ClaimReceipt extends Model {}
  ClaimReceipt.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      receivedOn: { type: DataTypes.DATEONLY, allowNull: false },
      reference: { type: DataTypes.STRING(120), allowNull: true },
      recordedByUserId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'ClaimReceipt', tableName: 'claim_receipts', underscored: true },
  );
  ClaimReceipt.associate = (models) => {
    ClaimReceipt.belongsTo(models.ClaimTracking, { foreignKey: 'claimTrackingId', as: 'claim' });
  };
  return ClaimReceipt;
};
