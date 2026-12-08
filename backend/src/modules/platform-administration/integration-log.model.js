const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class IntegrationLog extends Model {}
  IntegrationLog.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      service: { type: DataTypes.STRING(12), allowNull: false },
      operation: { type: DataTypes.STRING(32), allowNull: false },
      mode: { type: DataTypes.STRING(10), allowNull: false },
      outcome: { type: DataTypes.STRING(10), allowNull: false },
      errorCode: DataTypes.STRING(40),
      correlationId: { type: DataTypes.UUID, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('now()') },
    },
    { sequelize, modelName: 'IntegrationLog', tableName: 'integration_logs', underscored: true, timestamps: false },
  );
  return IntegrationLog;
};
