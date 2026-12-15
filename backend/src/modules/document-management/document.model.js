const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class Document extends Model {}
  Document.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      classification: { type: DataTypes.STRING(32), allowNull: false },
      organizationId: { type: DataTypes.UUID, allowNull: true },
      ownerUserId: { type: DataTypes.UUID, allowNull: true },
      category: { type: DataTypes.STRING(32), allowNull: false },
      storageKey: { type: DataTypes.STRING(80), allowNull: false, unique: true },
      originalFilename: { type: DataTypes.STRING(180), allowNull: false },
      mimeType: { type: DataTypes.STRING(80), allowNull: false },
      sizeBytes: { type: DataTypes.BIGINT, allowNull: false },
      sha256: { type: DataTypes.STRING(64), allowNull: false },
      uploadedByUserId: { type: DataTypes.UUID, allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'ready' },
      // Biblioteca «Mis documentos»: nombre y categoría elegidos por la persona (opcionales).
      displayName: { type: DataTypes.STRING(120), allowNull: true },
      docCategory: { type: DataTypes.STRING(20), allowNull: true },
    },
    { sequelize, modelName: 'Document', tableName: 'documents', underscored: true },
  );
  Document.associate = (models) => {
    // Un trabajo por tipo: extracción (carga) y lectura con IA (fase 3).
    Document.hasOne(models.DocumentProcessingJob, {
      foreignKey: 'documentId',
      as: 'processingJob',
      scope: { jobType: 'text_extraction' },
    });
    Document.hasOne(models.DocumentProcessingJob, {
      foreignKey: 'documentId',
      as: 'readingJob',
      scope: { jobType: 'policy_reading' },
    });
    Document.hasMany(models.PolicyVersion, { foreignKey: 'documentId', as: 'policyVersions' });
  };
  return Document;
};
