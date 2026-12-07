const { DataTypes, Model } = require('sequelize');

const REQUEST_TYPES = ['access', 'rectification', 'export', 'deletion', 'consent_revocation'];
const REQUEST_STATUSES = ['received', 'in_review', 'completed', 'rejected', 'cancelled'];

const exported = (sequelize) => {
  class PrivacyRequest extends Model {}
  PrivacyRequest.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      requestType: { type: DataTypes.STRING(30), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'received' },
      handledByUserId: { type: DataTypes.UUID, allowNull: true },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'PrivacyRequest', tableName: 'privacy_requests', underscored: true },
  );
  PrivacyRequest.associate = (models) => {
    PrivacyRequest.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
  };
  return PrivacyRequest;
};

module.exports = exported;
module.exports.REQUEST_TYPES = REQUEST_TYPES;
module.exports.REQUEST_STATUSES = REQUEST_STATUSES;
