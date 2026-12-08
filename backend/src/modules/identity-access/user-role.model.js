// C03 (ADR 0028): asignación vigente de rol. Es la fuente de verdad; `users.role` es su copia.
const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class UserRole extends Model {}
  UserRole.init(
    {
      userId: { type: DataTypes.UUID, primaryKey: true },
      roleCode: { type: DataTypes.STRING(30), primaryKey: true },
    },
    { sequelize, modelName: 'UserRole', tableName: 'user_roles', underscored: true },
  );
  return UserRole;
};
