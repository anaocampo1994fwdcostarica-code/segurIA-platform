const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class ClaimExpedientVersion extends Model {}
  ClaimExpedientVersion.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      claimTrackingId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      versionNumber: { type: DataTypes.INTEGER, allowNull: false },
      generationKey: { type: DataTypes.UUID, allowNull: false },
      manifest: { type: DataTypes.JSONB, allowNull: false },
      sha256: { type: DataTypes.STRING(64), allowNull: false },
      // Sin `timestamps`, Sequelize no la rellena: hace falta el valor por omisión.
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
    {
      sequelize,
      modelName: 'ClaimExpedientVersion',
      tableName: 'claim_expedient_versions',
      underscored: true,
      timestamps: false,
    },
  );
  ClaimExpedientVersion.associate = (models) => {
    ClaimExpedientVersion.belongsTo(models.ClaimTracking, { foreignKey: 'claimTrackingId', as: 'claim' });
    ClaimExpedientVersion.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  };
  return ClaimExpedientVersion;
};
