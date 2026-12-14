// Preanálisis de cobertura: lectura local del PDF vigente aplicada a una situación concreta.
// No usa modelo de IA, no guarda la consulta, no crea trámites y no requiere consentimiento de IA.
// Cada envío deja UN registro técnico sin contenido: ni la situación ni el texto del servicio.
const { ownerScope } = require('../../shared/access/access-context');
const documents = require('../document-management/document.service');
const reader = require('./policy-reader.service');
const costs = require('./cost-estimate.service');
const { buildPreanalysis, listServices } = require('./preanalysis');
const jobs = require('./orchestration/agent-jobs.service');
const { claimGuidance, policyFallback } = require('./policy-fallback');
const interactions = require('./interaction.service');

async function load(ctx, policyId, versionId) {
  ownerScope(ctx);
  const resolved = await costs.resolveVersion(ctx, policyId, versionId);
  return { versionId: resolved, data: await reader.loadPolicyFacts(ctx, policyId, resolved) };
}

/** Datos del formulario: aseguradora, servicios de la póliza y estado del análisis (la versión queda en el servidor). */
async function setup(ctx, policyId, versionId) {
  const { versionId: resolved, data } = await load(ctx, policyId, versionId);
  const analysis = await reader.getAnalysis(ctx, policyId, resolved);
  const { services, overview } = listServices(data.facts);
  return {
    policyId,
    versionId: resolved,
    readable: data.facts.readable,
    demo: data.facts.costs.demo,
    documentData: overview.documentData,
    analysis: { status: analysis.status, confirmed: analysis.confirmed },
    services,
  };
}

async function run(ctx, policyId, input) {
  const { versionId, data } = await load(ctx, policyId, input.versionId);
  const own = (await documents.list(ctx)).filter((doc) => doc.classification === 'personal_private');
  const result = buildPreanalysis({
    facts: data.facts,
    documents: own.map((doc) => ({ id: doc.id, filename: doc.filename })),
    situation: {
      serviceKey: input.serviceKey,
      serviceText: input.serviceText,
      stage: input.stage,
      serviceDate: input.serviceDate,
      text: input.situation,
    },
  });
  // Resultados ya guardados de los agentes: solo lectura, sin llamar al modelo.
  const [coverage, exclusions] = await Promise.all(
    ['coverage', 'exclusions'].map((kind) =>
      jobs.view(ctx, { kind, subjectType: 'policy_version', subjectId: versionId, subjectKey: '' }).catch(() => null),
    ),
  );
  const annotated = data.annotate(result);
  await recordRun(ctx, policyId, versionId, result.coverage.status);
  return {
    policyId,
    versionId,
    ...annotated,
    savedInsights: { coverage, exclusions },
    fallback: policyFallback(data),
    guidance: claimGuidance(data, annotated),
  };
}

/** Agente, versión, fecha y resultado; sin `result`. Mejor esfuerzo: nunca tumba la respuesta. */
async function recordRun(ctx, policyId, versionId, coverage) {
  try {
    await interactions.record(ctx, {
      agent: 'coverage_ai',
      policyId,
      policyVersionId: versionId,
      // El prefijo identifica una lectura sin modelo y conserva la versión del motor.
      promptVersion: 'deterministic-reader.preanalysis.v1',
      isSimulated: false,
      status: coverage === 'not_specific' ? 'insufficient_info' : 'answered',
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`No se registró el preanálisis (${error.name})`);
  }
}

module.exports = { run, setup };
