// Pertenencia de un gestor de aseguradora (insurer_manager) a su organización (tarea 1.6).
// Un usuario tiene como máximo una membresía (UNIQUE user_id en la migración).
const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class OrganizationMembership extends Model {}

  OrganizationMembership.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false, unique: true },
      organizationId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'OrganizationMembership', tableName: 'organization_memberships', underscored: true },
  );

  OrganizationMembership.associate = (models) => {
    OrganizationMembership.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
    OrganizationMembership.belongsTo(models.Organization, { foreignKey: 'organizationId', as: 'organization' });
  };

  return OrganizationMembership;
};
