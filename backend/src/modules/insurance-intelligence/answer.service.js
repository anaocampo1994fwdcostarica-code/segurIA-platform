// CoverageAI, ExclusionAI y el núcleo de respuesta fundamentada de SeguroChat.
const { hasForbiddenLanguage, normalize, numbersSupported, redact } = require('./text-safety');
const { buildEvidence, describe, verifyCitations } = require('./evidence');
const interactions = require('./interaction.service');
const policies = require('../insurance-policies/policy.service');

const DISCLAIMER =
  'Orientación informativa basada en el documento. No aprueba ni garantiza coberturas; la aseguradora tiene la decisión.';
const CONFIRM_WITH_INSURER = 'Confirme con su aseguradora cómo aplica esto a su caso concreto.';
const NOT_FOUND = 'No se encontró información suficiente en las cláusulas confirmadas de esta versión.';

const AGENT_TYPES = Object.freeze({
  coverage_ai: ['coverage', 'limit', 'deductible', 'copay', 'waiting_period'],
  exclusion_ai: ['exclusion', 'limit', 'waiting_period'],
});

/** Conserva solo los puntos cuyas citas y cifras se verifican contra la evidencia. */
function validatePoints(points, evidence) {
  const valid = [];
  for (const point of points) {
    const citations = verifyCitations(point.citations, evidence);
    if (!citations) continue;
    const quotes = citations.map((c) => c.quote);
    if (numbersSupported(point.statement, quotes)) valid.push({ statement: point.statement, citations });
  }
  return valid;
}

const safeNotes = (notes) => notes.filter((note) => !hasForbiddenLanguage(note) && numbersSupported(note, []));

/**
 * El lenguaje prohibido se evalúa sobre la prosa generada. Solo se exime una cita que sea el
 * fragmento COMPLETO: una parcial podría recortar la negación ("no se garantiza").
 */
function generatedProseIsForbidden(points, evidence) {
  const whole = new Set(evidence.map((item) => normalize(item.text)));
  return points.some((point) =>
    hasForbiddenLanguage(
      point.citations.reduce(
        (text, c) => (whole.has(normalize(c.quote)) ? text.replace(c.quote, '') : text),
        point.statement,
      ),
    ),
  );
}

const emptyResult = (extraNotFound = []) => ({
  points: [],
  notFound: [NOT_FOUND, ...extraNotFound],
  needsConfirmation: [CONFIRM_WITH_INSURER],
});

/** Distingue lo encontrado, lo no encontrado y lo que debe confirmar la aseguradora. */
function shapeResult(output, evidence) {
  const points = validatePoints(output.points, evidence);
  if (generatedProseIsForbidden(points, evidence))
    return {
      status: 'blocked_by_validator',
      result: emptyResult(['La respuesta generada se descartó por contener afirmaciones no permitidas.']),
    };
  if (output.outcome !== 'answered' || points.length === 0)
    return { status: 'insufficient_info', result: emptyResult(safeNotes(output.notFound)) };
  return {
    status: 'answered',
    result: {
      points,
      notFound: safeNotes(output.notFound),
      needsConfirmation: [CONFIRM_WITH_INSURER, ...safeNotes(output.needsConfirmation)],
    },
  };
}

/** Respuesta fundamentada. Sin evidencia candidata no se llama al modelo. */
async function answerQuestion(
  ctx,
  { agent = 'seguro_chat', version, question, types, history = '', withKnowledge = false, claimContext = null },
) {
  const safeQuestion = redact(question, version);
  const evidence = await buildEvidence(ctx, version, { types, question: safeQuestion, withKnowledge });
  const base = { policyId: version.policyId, policyVersionId: version.versionId };
  let shaped = { status: 'insufficient_info', result: emptyResult() };
  let trace = { ...base, agent, promptVersion: 'sin-llamada', isSimulated: false };
  let mode = 'none';
  if (evidence.length > 0) {
    const reply = await interactions.invoke(ctx, agent, {
      ...base,
      sections: {
        evidencia: describe(evidence),
        ...(history && { 'historial (contexto, no es evidencia)': history }),
        ...(claimContext && {
          'seguimiento personal (contexto del titular, no prueba de requisitos)': JSON.stringify(claimContext),
        }),
        consulta: safeQuestion,
      },
      simulationInput: { question: safeQuestion, evidence },
    });
    trace = reply.trace;
    mode = trace.isSimulated ? 'simulated' : 'live';
    shaped = shapeResult(reply.output, evidence);
  }
  const citations = shaped.result.points.flatMap((point) => point.citations);
  const row = await interactions.record(ctx, { ...trace, ...shaped, citations });
  return {
    interactionId: row.id,
    agent,
    ...shaped,
    mode,
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    disclaimer: DISCLAIMER,
  };
}

async function ask(ctx, agent, { policyId, versionId, question }) {
  await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  return answerQuestion(ctx, { agent, version, question, types: AGENT_TYPES[agent] });
}

async function askClaimAssistant(ctx, { claimId, versionId, question }) {
  await interactions.assertCanRun(ctx);
  const claims = require('../claims-tracking/claims.service');
  const claim = await claims.get(ctx, claimId);
  const version = await policies.getOwnVersion(ctx, claim.policyId, versionId);
  return answerQuestion(ctx, {
    agent: 'claim_assistant',
    version,
    question,
    types: ['requirement', 'waiting_period'],
    withKnowledge: true,
    claimContext: {
      claimType: claim.claimType,
      policyType: claim.policyType,
      status: claim.status,
      requirements: claim.requirements.map(({ title, fulfilled }) => ({ title, fulfilled })),
    },
  });
}

module.exports = {
  answerQuestion,
  askCoverage: (ctx, input) => ask(ctx, 'coverage_ai', input),
  askExclusions: (ctx, input) => ask(ctx, 'exclusion_ai', input),
  askClaimAssistant,
  shapeResult,
  validatePoints,
};
