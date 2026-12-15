const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class ClaimTracking extends Model {}
  ClaimTracking.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: false },
      claimType: { type: DataTypes.STRING(16), allowNull: false },
      insuranceType: { type: DataTypes.STRING(20), allowNull: false },
      title: { type: DataTypes.STRING(160), allowNull: false },
      description: { type: DataTypes.STRING(2000), allowNull: true },
      status: { type: DataTypes.STRING(24), allowNull: false },
      eventDate: { type: DataTypes.DATEONLY, allowNull: false },
      submittedAt: { type: DataTypes.DATE, allowNull: true },
      nextDeadline: { type: DataTypes.DATEONLY, allowNull: true },
      amountRequested: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      amountApproved: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      amountReceived: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: '0.00' },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      externalReference: { type: DataTypes.STRING(120), allowNull: true },
      careType: { type: DataTypes.STRING(20), allowNull: true },
      providerName: { type: DataTypes.STRING(160), allowNull: true },
      amountPaidProvider: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      submittedOn: { type: DataTypes.DATEONLY, allowNull: true },
    },
    { sequelize, modelName: 'ClaimTracking', tableName: 'claim_trackings', underscored: true },
  );
  ClaimTracking.associate = (models) => {
    ClaimTracking.belongsTo(models.Policy, { foreignKey: 'policyId', as: 'policy' });
    ClaimTracking.belongsTo(models.User, { foreignKey: 'userId', as: 'owner' });
    ClaimTracking.hasMany(models.ClaimTrackingStep, { foreignKey: 'claimTrackingId', as: 'history' });
    ClaimTracking.hasMany(models.ClaimRequirement, { foreignKey: 'claimTrackingId', as: 'requirements' });
    ClaimTracking.hasMany(models.ClaimReceipt, { foreignKey: 'claimTrackingId', as: 'receipts' });
    ClaimTracking.belongsToMany(models.Document, {
      through: models.ClaimTrackingDocument,
      foreignKey: 'claimTrackingId',
      otherKey: 'documentId',
      as: 'documents',
    });
    ClaimTracking.hasMany(models.PersonalExpense, { foreignKey: 'claimTrackingId', as: 'expenses' });
  };
  return ClaimTracking;
};
