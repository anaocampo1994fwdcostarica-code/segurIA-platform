const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class UserConsent extends Model {}
  UserConsent.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      legalDocumentVersionId: { type: DataTypes.UUID, allowNull: false },
      purpose: { type: DataTypes.STRING(50), allowNull: false },
      decision: { type: DataTypes.STRING(20), allowNull: false },
      grantedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'UserConsent', tableName: 'user_consents', underscored: true },
  );
  UserConsent.associate = (models) => {
    UserConsent.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
    UserConsent.belongsTo(models.LegalDocumentVersion, {
      foreignKey: 'legalDocumentVersionId',
      as: 'legalDocumentVersion',
    });
  };
  return UserConsent;
};
