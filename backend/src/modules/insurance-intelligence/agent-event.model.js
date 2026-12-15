const { DataTypes, Model } = require('sequelize');

// Bandeja de salida (outbox) de eventos de negocio que activan agentes (ADR 0034). Se escribe en la
// misma transacción que el cambio de negocio; la lee el reconciliador (orchestration/reconciler.js).
module.exports = (sequelize) => {
  class AgentEvent extends Model {}
  AgentEvent.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      event: { type: DataTypes.STRING(40), allowNull: false },
      subjectType: { type: DataTypes.STRING(20), allowNull: false },
      subjectId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      fingerprint: { type: DataTypes.CHAR(64), allowNull: false },
      status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'pending' },
      attempts: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
      processedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'AgentEvent', tableName: 'agent_events', underscored: true },
  );
  return AgentEvent;
};
