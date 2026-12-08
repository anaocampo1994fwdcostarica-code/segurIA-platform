const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AssistanceContact extends Model {}
  AssistanceContact.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      providerId: { type: DataTypes.UUID, allowNull: false },
      organizationId: { type: DataTypes.UUID, allowNull: false },
      dataOrigin: { type: DataTypes.STRING(16), allowNull: false },
      name: { type: DataTypes.STRING(120), allowNull: false },
      role: { type: DataTypes.STRING(100), allowNull: true },
      phone: { type: DataTypes.STRING(40), allowNull: true },
      email: { type: DataTypes.STRING(254), allowNull: true },
      sourceName: { type: DataTypes.STRING(160), allowNull: false },
      sourceUrl: { type: DataTypes.STRING(500), allowNull: true },
      sourceUpdatedAt: { type: DataTypes.DATEONLY, allowNull: false },
      verifiedAt: { type: DataTypes.DATE, allowNull: false },
      verifiedByUserId: { type: DataTypes.UUID, allowNull: false },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, modelName: 'AssistanceContact', tableName: 'assistance_contacts', underscored: true },
  );
  AssistanceContact.associate = (models) => {
    AssistanceContact.belongsTo(models.AssistanceProvider, { foreignKey: 'providerId', as: 'provider' });
    AssistanceContact.belongsTo(models.Organization, { foreignKey: 'organizationId', as: 'organization' });
  };
  return AssistanceContact;
};
