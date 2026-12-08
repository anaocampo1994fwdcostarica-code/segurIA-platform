const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class NotificationPreference extends Model {}
  NotificationPreference.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      type: { type: DataTypes.STRING(24), allowNull: false },
      emailEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    {
      sequelize,
      modelName: 'NotificationPreference',
      tableName: 'notification_preferences',
      underscored: true,
    },
  );
  return NotificationPreference;
};
