const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class Notification extends Model {}
  Notification.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      channel: { type: DataTypes.STRING(8), allowNull: false },
      type: { type: DataTypes.STRING(24), allowNull: false },
      title: { type: DataTypes.STRING(120), allowNull: false },
      body: { type: DataTypes.STRING(500), allowNull: false },
      dedupeKey: { type: DataTypes.STRING(200), allowNull: false, unique: true },
      sentAt: { type: DataTypes.DATE, allowNull: true },
      readAt: { type: DataTypes.DATE, allowNull: true },
      lastAttemptAt: { type: DataTypes.DATE, allowNull: true },
      attempts: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
      providerMessageId: { type: DataTypes.STRING(64), allowNull: true },
      deliveryStatus: { type: DataTypes.STRING(12), allowNull: true },
      deliveryErrorCode: { type: DataTypes.STRING(40), allowNull: true },
      deliveryUpdatedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'Notification', tableName: 'notifications', underscored: true },
  );
  return Notification;
};
