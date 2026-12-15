const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class PolicyContractClause extends Model {}
  PolicyContractClause.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      policyId: { type: DataTypes.UUID, allowNull: false },
      ownerUserId: { type: DataTypes.UUID, allowNull: false },
      sourceContractDocumentId: { type: DataTypes.UUID, allowNull: false },
      clauseKey: { type: DataTypes.STRING(100), allowNull: false },
      clauseType: { type: DataTypes.STRING(32), allowNull: false },
      title: { type: DataTypes.STRING(200), allowNull: false },
      sectionRef: { type: DataTypes.STRING(120), allowNull: true },
      sourcePage: { type: DataTypes.INTEGER, allowNull: false },
      sourceQuote: { type: DataTypes.STRING(1000), allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: true },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      evidenceStatus: { type: DataTypes.STRING(24), allowNull: false },
      sourceType: { type: DataTypes.STRING(16), allowNull: false },
      analysisRunId: { type: DataTypes.UUID, allowNull: true },
      recordedByUserId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'PolicyContractClause', tableName: 'policy_contract_clauses', underscored: true },
  );
  PolicyContractClause.associate = (models) => {
    PolicyContractClause.belongsTo(models.PolicyContractDocument, {
      foreignKey: 'sourceContractDocumentId',
      as: 'sourceDocument',
    });
  };
  return PolicyContractClause;
};
