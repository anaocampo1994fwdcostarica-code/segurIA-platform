const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class PolicyContractDocument extends Model {}
  PolicyContractDocument.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      policyId: { type: DataTypes.UUID, allowNull: false },
      ownerUserId: { type: DataTypes.UUID, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      legacyVersionId: { type: DataTypes.UUID, allowNull: true },
      documentType: { type: DataTypes.STRING(40), allowNull: false },
      versionLabel: { type: DataTypes.STRING(80), allowNull: true },
      issuedOn: { type: DataTypes.DATEONLY, allowNull: true },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: true },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      incorporatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('now()') },
      sourceType: { type: DataTypes.STRING(24), allowNull: false },
      extractionStatus: { type: DataTypes.STRING(24), allowNull: false },
      confirmationStatus: { type: DataTypes.STRING(24), allowNull: false },
      confirmationPage: { type: DataTypes.INTEGER, allowNull: true },
      confirmationQuote: { type: DataTypes.STRING(1000), allowNull: true },
      confirmedByUserId: { type: DataTypes.UUID, allowNull: true },
      confirmedAt: { type: DataTypes.DATE, allowNull: true },
      modifiesDocumentId: { type: DataTypes.UUID, allowNull: true },
      relationNote: { type: DataTypes.STRING(1000), allowNull: true },
      affectedClauseIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      affectedBenefitKeys: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    },
    { sequelize, modelName: 'PolicyContractDocument', tableName: 'policy_contract_documents', underscored: true },
  );
  PolicyContractDocument.associate = (models) => {
    PolicyContractDocument.belongsTo(models.Policy, { foreignKey: 'policyId', as: 'policy' });
    PolicyContractDocument.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
    PolicyContractDocument.belongsTo(models.PolicyVersion, { foreignKey: 'legacyVersionId', as: 'legacyVersion' });
  };
  return PolicyContractDocument;
};
