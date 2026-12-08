const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class ClaimTrackingDocument extends Model {}
  ClaimTrackingDocument.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      attachedByUserId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'ClaimTrackingDocument', tableName: 'claim_tracking_documents', underscored: true },
  );
  ClaimTrackingDocument.associate = (models) => {
    ClaimTrackingDocument.belongsTo(models.ClaimTracking, { foreignKey: 'claimTrackingId', as: 'claim' });
    ClaimTrackingDocument.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  };
  return ClaimTrackingDocument;
};
