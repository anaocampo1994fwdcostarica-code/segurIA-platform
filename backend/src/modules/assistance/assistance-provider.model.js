const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AssistanceProvider extends Model {}
  AssistanceProvider.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      dataOrigin: { type: DataTypes.STRING(16), allowNull: false },
      name: { type: DataTypes.STRING(160), allowNull: false },
      category: { type: DataTypes.STRING(40), allowNull: false },
      policyType: { type: DataTypes.STRING(16), allowNull: true },
      details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      specialty: { type: DataTypes.STRING(100), allowNull: true },
      services: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      location: { type: DataTypes.STRING(300), allowNull: true },
      serviceArea: { type: DataTypes.STRING(160), allowNull: true },
      sourceName: { type: DataTypes.STRING(160), allowNull: false },
      sourceUrl: { type: DataTypes.STRING(500), allowNull: true },
      sourceUpdatedAt: { type: DataTypes.DATEONLY, allowNull: false },
      verifiedAt: { type: DataTypes.DATE, allowNull: false },
      verifiedByUserId: { type: DataTypes.UUID, allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveUntil: { type: DataTypes.DATEONLY, allowNull: true },
      visibility: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'insured' },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'active' },
    },
    { sequelize, modelName: 'AssistanceProvider', tableName: 'assistance_providers', underscored: true },
  );
  AssistanceProvider.associate = (models) => {
    AssistanceProvider.hasMany(models.AssistanceContact, { foreignKey: 'providerId', as: 'contacts' });
    AssistanceProvider.belongsTo(models.Organization, { foreignKey: 'organizationId', as: 'organization' });
  };
  return AssistanceProvider;
};
