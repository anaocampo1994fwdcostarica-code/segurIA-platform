const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class EmailVerificationToken extends Model {}
  EmailVerificationToken.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
      invalidatedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    {
      sequelize,
      modelName: 'EmailVerificationToken',
      tableName: 'email_verification_tokens',
      underscored: true,
      timestamps: false,
    },
  );
  EmailVerificationToken.associate = (models) => {
    EmailVerificationToken.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
  };
  return EmailVerificationToken;
};
