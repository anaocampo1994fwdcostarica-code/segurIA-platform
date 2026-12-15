// CoverageAI, ExclusionAI y ClaimAssistant como agentes del motor compartido (ADR 0032).
const interactions = require('./interaction.service');
const sources = require('./agents/sources');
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

// Preguntas generales («¿qué exclusiones tiene?»): ExclusionAI y CoverageAI responden con el mismo
// lector que SeguroChat, sin modelo, para que las tres vías digan lo mismo. Solo con cláusulas
// confirmadas de ese tipo; sin ellas sigue el camino habitual, que se abstiene sin llamar.
const GENERAL = Object.freeze({
  coverage_ai: { intents: ['coverage'], types: ['coverage'] },
  exclusion_ai: { intents: ['exclusions', 'waiting'], types: ['exclusion', 'waiting_period'] },
});

async function answerGeneral(ctx, agent, { policyId, version, question }) {
  // Carga diferida: chat-answers ya importa DISCLAIMER de este módulo.
  const { answerFromData, isGeneralQuestion } = require('./chat-answers');
  const rule = GENERAL[agent];
  if (!rule || !rule.intents.includes(isGeneralQuestion(question))) return null;
  if (!(await sources.confirmedClauses(ctx, version, rule.types)).length) return null;
  const exact = await answerFromData(ctx, { version, message: question });
  if (!exact) return null;
  const row = await interactions.record(ctx, {
    agent,
    policyId,
    policyVersionId: version.versionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    status: exact.status,
    result: { engine: 'chat-answers.v1', ...exact },
  });
  return {
    status: exact.status,
    mode: 'none',
    result: exact.result,
    activity: [],
    interactionId: row.id,
    runId: null,
    agent,
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    disclaimer: DISCLAIMER,
  };
}

async function ask(ctx, agent, { policyId, versionId, question }) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const general = await answerGeneral(ctx, agent, { policyId, version, question });
  if (general) return general;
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
