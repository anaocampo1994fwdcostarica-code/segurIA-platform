const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class ClaimRequirementEvidence extends Model {}
  ClaimRequirementEvidence.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      requirementId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      reviewStatus: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'associated' },
      evidenceNote: { type: DataTypes.STRING(1000), allowNull: true },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
      retiredAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'ClaimRequirementEvidence', tableName: 'claim_requirement_evidence', underscored: true },
  );
  ClaimRequirementEvidence.associate = (models) => {
    ClaimRequirementEvidence.belongsTo(models.ClaimRequirement, { foreignKey: 'requirementId', as: 'requirement' });
    ClaimRequirementEvidence.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  };
  return ClaimRequirementEvidence;
};
