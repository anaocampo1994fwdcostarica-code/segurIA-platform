const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class DocumentConsolidation extends Model {}
  DocumentConsolidation.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      generationKey: { type: DataTypes.UUID, allowNull: false },
      manifest: { type: DataTypes.JSONB, allowNull: false },
      pageCount: { type: DataTypes.INTEGER, allowNull: false },
      sha256: { type: DataTypes.STRING(64), allowNull: false },
      // Unificar de nuevo un consolidado crea la siguiente versión de la misma serie.
      seriesId: { type: DataTypes.UUID, allowNull: false, defaultValue: DataTypes.UUIDV4 },
      versionNumber: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      // Sin `timestamps`, Sequelize no la rellena: hace falta el valor por omisión.
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
    {
      sequelize,
      modelName: 'DocumentConsolidation',
      tableName: 'document_consolidations',
      underscored: true,
      timestamps: false,
    },
  );
  DocumentConsolidation.associate = (models) =>
    DocumentConsolidation.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
  return DocumentConsolidation;
};
