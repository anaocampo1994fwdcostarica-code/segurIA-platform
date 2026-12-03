const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class LegalDocumentVersion extends Model {}
  LegalDocumentVersion.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      legalDocumentId: { type: DataTypes.UUID, allowNull: false },
      version: { type: DataTypes.STRING(40), allowNull: false },
      content: { type: DataTypes.TEXT, allowNull: false },
      contentHash: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'draft' },
      publishedAt: { type: DataTypes.DATE, allowNull: true },
      effectiveFrom: { type: DataTypes.DATE, allowNull: false },
      effectiveTo: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'LegalDocumentVersion', tableName: 'legal_document_versions', underscored: true },
  );
  LegalDocumentVersion.associate = (models) => {
    LegalDocumentVersion.belongsTo(models.LegalDocument, { foreignKey: 'legalDocumentId', as: 'document' });
    LegalDocumentVersion.hasMany(models.UserConsent, { foreignKey: 'legalDocumentVersionId', as: 'consents' });
  };
  return LegalDocumentVersion;
};
