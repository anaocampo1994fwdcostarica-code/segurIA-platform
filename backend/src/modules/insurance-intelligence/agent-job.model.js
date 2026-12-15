const { DataTypes, Model } = require('sequelize');

// Cola de trabajos de agentes (ADR 0034). Los cambios de estado se hacen con SQL atómico en
// orchestration/job-queue.js; el modelo describe la tabla.
module.exports = (sequelize) => {
  class AgentJob extends Model {}
  AgentJob.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      agent: { type: DataTypes.STRING(24), allowNull: false },
      triggerEvent: { type: DataTypes.STRING(40), allowNull: false },
      triggerMode: { type: DataTypes.STRING(10), allowNull: false },
      subjectType: { type: DataTypes.STRING(20), allowNull: false },
      subjectId: { type: DataTypes.UUID, allowNull: true },
      subjectKey: { type: DataTypes.STRING(64), allowNull: false, defaultValue: '' },
      policyId: { type: DataTypes.UUID, allowNull: true },
      policyVersionId: { type: DataTypes.UUID, allowNull: true },
      agentVersion: { type: DataTypes.STRING(40), allowNull: false },
      inputHash: { type: DataTypes.CHAR(64), allowNull: false },
      idempotencyKey: { type: DataTypes.CHAR(64), allowNull: false },
      status: { type: DataTypes.STRING(10), allowNull: false },
      skipReason: { type: DataTypes.STRING(30), allowNull: true },
      attempts: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
      maxAttempts: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 3 },
      parentJobId: { type: DataTypes.UUID, allowNull: true },
      runId: { type: DataTypes.UUID, allowNull: true },
      interactionId: { type: DataTypes.UUID, allowNull: true },
      errorCode: { type: DataTypes.STRING(40), allowNull: true },
      lockedBy: { type: DataTypes.UUID, allowNull: true },
      leaseToken: { type: DataTypes.UUID, allowNull: true },
      leaseExpiresAt: { type: DataTypes.DATE, allowNull: true },
      startedAt: { type: DataTypes.DATE, allowNull: true },
      finishedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'AgentJob', tableName: 'agent_jobs', underscored: true },
  );
  return AgentJob;
};
