// CoverageAI, ExclusionAI y ClaimAssistant como agentes del motor compartido (ADR 0032).
const interactions = require('./interaction.service');
const policies = require('../insurance-policies/policy.service');
const { execute } = require('./agents/execute');
const { shapeResult, validatePoints } = require('./agents/shape');

const DISCLAIMER =
  'Orientación informativa basada en el documento. No aprueba ni garantiza coberturas; la aseguradora tiene la decisión.';

async function respond(ctx, agent, { scope, question, sections }) {
  const reply = await execute(ctx, agent, { scope, question, sections });
  // La traza de la ejecución queda enlazada al trabajo que la originó (ADR 0034).
  const runId = reply.outcome?.run.id ?? null;
  delete reply.outcome;
  const { version } = scope;
  return {
    ...reply,
    runId,
    agent,
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    disclaimer: DISCLAIMER,
  };
}

async function ask(ctx, agent, { policyId, versionId, question }) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  return respond(ctx, agent, { scope: { version, memoryGeneration }, question });
}

async function askClaimAssistant(ctx, { claimId, versionId, question }) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const claims = require('../claims-tracking/claims.service');
  const claim = await claims.get(ctx, claimId);
  const version = await policies.getOwnVersion(ctx, claim.policyId, versionId);
  return respond(ctx, 'claim_assistant', { scope: { version, claimId, memoryGeneration }, question });
}

module.exports = {
  DISCLAIMER,
  askCoverage: (ctx, input) => ask(ctx, 'coverage_ai', input),
  askExclusions: (ctx, input) => ask(ctx, 'exclusion_ai', input),
  askClaimAssistant,
  shapeResult,
  validatePoints,
};
