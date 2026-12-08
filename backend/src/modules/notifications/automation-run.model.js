const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class AutomationRun extends Model {}
  AutomationRun.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      workflow: { type: DataTypes.STRING(24), allowNull: false },
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'running' },
      signatureHash: { type: DataTypes.CHAR(64), allowNull: false },
      correlationId: { type: DataTypes.STRING(64), allowNull: true },
      errorCode: { type: DataTypes.STRING(40), allowNull: true },
      selected: { type: DataTypes.INTEGER, allowNull: true },
      created: { type: DataTypes.INTEGER, allowNull: true },
      duplicates: { type: DataTypes.INTEGER, allowNull: true },
      emailsSent: { type: DataTypes.INTEGER, allowNull: true },
      emailsFailed: { type: DataTypes.INTEGER, allowNull: true },
      emailsSkipped: { type: DataTypes.INTEGER, allowNull: true },
      emailMode: { type: DataTypes.STRING(12), allowNull: true },
      startedAt: { type: DataTypes.DATE, allowNull: false },
      finishedAt: { type: DataTypes.DATE, allowNull: true },
      durationMs: { type: DataTypes.INTEGER, allowNull: true },
    },
    { sequelize, modelName: 'AutomationRun', tableName: 'automation_runs', underscored: true, timestamps: false },
  );
  return AutomationRun;
};
