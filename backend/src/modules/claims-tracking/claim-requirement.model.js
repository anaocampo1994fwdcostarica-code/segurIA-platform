const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class ClaimRequirement extends Model {}
  ClaimRequirement.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      sourceClauseId: { type: DataTypes.UUID, allowNull: true },
      title: { type: DataTypes.STRING(200), allowNull: false },
      description: { type: DataTypes.STRING(1000), allowNull: false },
      isFulfilled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      fulfilledAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'ClaimRequirement', tableName: 'claim_requirements', underscored: true },
  );
  ClaimRequirement.associate = (models) => {
    ClaimRequirement.belongsTo(models.ExtractedClause, { foreignKey: 'sourceClauseId', as: 'sourceClause' });
  };
  return ClaimRequirement;
};
