// ClaimAssistant: orientación sobre el trámite. Se encadena tras DocumentCheck y no se activa en
// estados terminales ni sin una versión vigente de la póliza.
const answers = require('../../answer.service');
const { TERMINAL_CLAIM_STATES } = require('../constants');
const { lastStep, loadClaim, requirementsMaterial } = require('./claim-context');
const results = require('../results.service');
const { OBJECTIVES } = require('../objectives');

module.exports = {
  agent: 'claim_assistant',
  kind: 'claim_guidance',
  subjectType: 'claim',
  payloadFromJob: (job) => ({ claimId: job.subjectId }),

  async plan(ctx, { claimId }) {
    const { claim, reference, versionId } = await loadClaim(ctx, claimId);
    const check = await results.current(ctx, { agent: 'document_check', subjectType: 'claim', subjectId: claim.id });
    const subject = { type: 'claim', id: claim.id, key: '', policyId: claim.policyId, versionId };
    const material = {
      claimId: claim.id,
      status: claim.status,
      lastStep: lastStep(claim),
      requirements: requirementsMaterial(claim),
      documentCheck: check?.id ?? null,
      objective: OBJECTIVES.claim_assistant.version,
    };
    const context = { claim, reference };
    if (TERMINAL_CLAIM_STATES.includes(claim.status)) return { subject, material, context, skip: 'TERMINAL_STATE' };
    if (!versionId) return { subject, material, context, skip: 'NOT_CONFIRMED' };
    return { subject, material, context, skip: null, noCall: false };
  },

  async execute(ctx, { claimId }, plan) {
    const reply = await answers.askClaimAssistant(ctx, {
      claimId,
      versionId: plan.subject.versionId,
      question: OBJECTIVES.claim_assistant.question,
    });
    return { interactionId: reply.interactionId, runId: reply.runId, status: reply.status, mode: reply.mode };
  },
};
