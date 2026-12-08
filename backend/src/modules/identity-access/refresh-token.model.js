const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class RefreshToken extends Model {}
  RefreshToken.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      sessionId: { type: DataTypes.UUID, allowNull: false },
      tokenHash: { type: DataTypes.CHAR(64), allowNull: false, unique: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      rotatedAt: { type: DataTypes.DATE, allowNull: true },
      replacedById: { type: DataTypes.UUID, allowNull: true },
    },
    { sequelize, modelName: 'RefreshToken', tableName: 'refresh_tokens', underscored: true, timestamps: false },
  );
  RefreshToken.associate = (models) => {
    RefreshToken.belongsTo(models.AuthSession, { foreignKey: 'sessionId', as: 'session' });
  };
  return RefreshToken;
};
