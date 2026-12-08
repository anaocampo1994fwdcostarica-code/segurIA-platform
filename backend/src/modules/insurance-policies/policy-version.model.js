const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class PolicyVersion extends Model {}
  PolicyVersion.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      policyId: { type: DataTypes.UUID, allowNull: false },
      versionNumber: { type: DataTypes.INTEGER, allowNull: false },
      documentId: { type: DataTypes.UUID, allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
    },
    { sequelize, modelName: 'PolicyVersion', tableName: 'policy_versions', underscored: true },
  );
  PolicyVersion.associate = (models) => {
    PolicyVersion.belongsTo(models.Document, { foreignKey: 'documentId', as: 'document' });
    PolicyVersion.belongsTo(models.Policy, { foreignKey: 'policyId', as: 'policy' });
  };
  return PolicyVersion;
};
