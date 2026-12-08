const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class ClaimTrackingStep extends Model {}
  ClaimTrackingStep.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      actorUserId: { type: DataTypes.UUID, allowNull: false },
      fromStatus: { type: DataTypes.STRING(24), allowNull: true },
      toStatus: { type: DataTypes.STRING(24), allowNull: false },
      note: { type: DataTypes.STRING(1000), allowNull: true },
      occurredAt: { type: DataTypes.DATE, allowNull: false },
    },
    { sequelize, modelName: 'ClaimTrackingStep', tableName: 'claim_tracking_steps', underscored: true },
  );
  return ClaimTrackingStep;
};
