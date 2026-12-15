// Perfil de una póliza (CoverageAI y ExclusionAI): se activa al CONFIRMARSE el análisis (ADR 0034
// decisión 5) y consulta solo cláusulas vigentes, con un objetivo interno versionado.
const policies = require('../../../insurance-policies/policy.service');
const { getAgent } = require('../../agents/definitions');
const sources = require('../../agents/sources');
const { fingerprintIds } = require('../input-hash');
const { OBJECTIVES } = require('../objectives');

function profileHandler(agentId, kind, ask) {
  const objective = OBJECTIVES[agentId];
  return {
    agent: agentId,
    kind,
    subjectType: 'policy_version',
    payloadFromJob: (job) => ({ policyId: job.policyId, versionId: job.subjectId }),

    async plan(ctx, { policyId, versionId }) {
      const agent = getAgent(agentId);
      const version = await policies.getOwnVersion(ctx, policyId, versionId);
      const current = await sources.confirmedClauses(ctx, version);
      const typed = current.filter((clause) => agent.clauseTypes.includes(clause.clauseType));
      const subject = {
        type: 'policy_version',
        id: version.versionId,
        key: '',
        policyId,
        versionId: version.versionId,
      };
      const material = { clauses: fingerprintIds(typed.map((clause) => clause.id)), objective: objective.version };
      // Sin análisis confirmado no hay cláusulas vigentes que perfilar.
      if (current.length === 0) return { subject, material, skip: 'NOT_CONFIRMED' };
      if (typed.length === 0) {
        const hasKnowledge =
          agent.tools.includes('consultar_conocimiento') &&
          (await sources.searchKnowledge(ctx, version, { query: objective.question })).length > 0;
        if (!hasKnowledge) return { subject, material, skip: 'NO_SOURCES' };
      }
      return { subject, material, skip: null, noCall: false };
    },

    async execute(ctx, { policyId, versionId }) {
      const reply = await ask(ctx, { policyId, versionId, question: objective.question });
      return { interactionId: reply.interactionId, runId: reply.runId, status: reply.status, mode: reply.mode };
    },
  };
}

module.exports = { profileHandler };
