// Aseguradora registrada en SegurIA (bounded context: organizations).
// Las restricciones se repiten en la migración: la base de datos es la última barrera.
const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class Organization extends Model {}

  Organization.init(
    {
      id: {
        type: DataTypes.UUID,
        primaryKey: true,
        defaultValue: sequelize.literal('gen_random_uuid()'),
      },
      name: {
        type: DataTypes.STRING(150),
        allowNull: false,
        // Igual que el CHECK de la migración: al menos 2 caracteres sin contar espacios.
        validate: {
          len: [2, 150],
          notBlank(value) {
            if (String(value).trim().length < 2) throw new Error('El nombre no puede estar en blanco');
          },
        },
      },
      legalId: {
        type: DataTypes.STRING(30),
        allowNull: false,
        unique: true,
        validate: {
          len: [1, 30],
          notBlank(value) {
            if (String(value).trim().length < 1) throw new Error('El identificador legal no puede estar en blanco');
          },
        },
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      sequelize,
      modelName: 'Organization',
      tableName: 'organizations',
      underscored: true,
    },
  );

  Organization.associate = (models) => {
    Organization.hasMany(models.OrganizationMembership, { foreignKey: 'organizationId', as: 'memberships' });
  };

  return Organization;
};
