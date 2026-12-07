const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class DocumentProcessingJob extends Model {}
  DocumentProcessingJob.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      documentId: { type: DataTypes.UUID, allowNull: false, unique: true },
      jobType: { type: DataTypes.STRING(30), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
      attempts: { type: DataTypes.INTEGER, allowNull: false },
      pageCount: { type: DataTypes.INTEGER, allowNull: true },
      characterCount: { type: DataTypes.INTEGER, allowNull: true },
      lastErrorCode: { type: DataTypes.STRING(40), allowNull: true },
      nextRetryAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'DocumentProcessingJob', tableName: 'document_processing_jobs', underscored: true },
  );
  DocumentProcessingJob.associate = (models) =>
    DocumentProcessingJob.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  return DocumentProcessingJob;
};
