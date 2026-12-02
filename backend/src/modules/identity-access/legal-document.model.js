const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class LegalDocument extends Model {}
  LegalDocument.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      documentType: { type: DataTypes.STRING(50), allowNull: false },
      slug: { type: DataTypes.STRING(120), allowNull: false, unique: true },
      audience: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'registration' },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'draft' },
    },
    { sequelize, modelName: 'LegalDocument', tableName: 'legal_documents', underscored: true },
  );
  LegalDocument.associate = (models) => {
    LegalDocument.hasMany(models.LegalDocumentVersion, { foreignKey: 'legalDocumentId', as: 'versions' });
  };
  return LegalDocument;
};
