const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AuditLog extends Model {}
  AuditLog.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('now()') },
      actorUserId: DataTypes.UUID,
      actorRole: DataTypes.STRING(30),
      action: { type: DataTypes.STRING(48), allowNull: false },
      outcome: { type: DataTypes.STRING(10), allowNull: false },
      resourceType: DataTypes.STRING(30),
      resourceId: DataTypes.UUID,
      organizationId: DataTypes.UUID,
      correlationId: { type: DataTypes.UUID, allowNull: false },
      detailCode: DataTypes.STRING(40),
    },
    { sequelize, modelName: 'AuditLog', tableName: 'audit_logs', underscored: true, timestamps: false },
  );
  return AuditLog;
};
