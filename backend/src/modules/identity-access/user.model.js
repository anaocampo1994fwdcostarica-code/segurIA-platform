const { DataTypes, Model } = require('sequelize');

const ROLES = ['insured', 'insurer_manager', 'platform_admin'];
const ACCOUNT_STATUSES = ['pending_email_verification', 'active', 'suspended', 'locked', 'pending_deletion', 'deleted'];

const exported = (sequelize) => {
  class User extends Model {}

  User.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      email: { type: DataTypes.STRING(320), allowNull: false, unique: true },
      fullName: { type: DataTypes.STRING(150), allowNull: false },
      passwordHash: { type: DataTypes.STRING(60), allowNull: false },
      role: { type: DataTypes.ENUM(...ROLES), allowNull: false, defaultValue: 'insured' },
      status: {
        type: DataTypes.ENUM(...ACCOUNT_STATUSES),
        allowNull: false,
        defaultValue: 'pending_email_verification',
      },
      emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'User', tableName: 'users', underscored: true },
  );

  User.associate = (models) => {
    User.hasMany(models.UserConsent, { foreignKey: 'userId', as: 'consents' });
    User.hasMany(models.EmailVerificationToken, { foreignKey: 'userId', as: 'emailVerificationTokens' });
    User.hasOne(models.OrganizationMembership, { foreignKey: 'userId', as: 'membership' });
  };

  return User;
};

module.exports = exported;
module.exports.ROLES = ROLES;
