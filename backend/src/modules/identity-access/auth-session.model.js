const { DataTypes, Model } = require('sequelize');

const SESSION_REVOKED_REASONS = ['logout', 'reuse', 'password_reset', 'expired', 'admin'];

module.exports = (sequelize) => {
  class AuthSession extends Model {}
  AuthSession.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      lastUsedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      idleExpiresAt: { type: DataTypes.DATE, allowNull: false },
      absoluteExpiresAt: { type: DataTypes.DATE, allowNull: false },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      revokedReason: { type: DataTypes.STRING(20), allowNull: true, validate: { isIn: [SESSION_REVOKED_REASONS] } },
    },
    { sequelize, modelName: 'AuthSession', tableName: 'auth_sessions', underscored: true, timestamps: false },
  );
  AuthSession.associate = (models) => {
    AuthSession.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
    AuthSession.hasMany(models.RefreshToken, { foreignKey: 'sessionId', as: 'refreshTokens' });
  };
  AuthSession.REVOKED_REASONS = SESSION_REVOKED_REASONS;
  return AuthSession;
};
