// CostAdvisor y DocumentCheck: el código calcula y decide; la IA solo explica con citas.
const policies = require('../insurance-policies/policy.service');
const claims = require('../claims-tracking/claims.service');
const financeService = require('../insurance-finance/finance.service');
const documents = require('../document-management/document.service');
const finance = require('../insurance-finance/cost-calculation.service');
const interactions = require('./interaction.service');
const { buildEvidence, describe, verifyCitations } = require('./evidence');
const { validatePoints } = require('./answer.service');
const { hasForbiddenLanguage, numbersSupported } = require('./text-safety');

const COST_DISCLAIMER =
  'Estimación calculada por SegurIA con los valores que usted indicó. No es una liquidación ni garantiza pago.';
const CHECK_DISCLAIMER = 'Lista orientativa. No aprueba documentos ni trámites; confirme con su aseguradora.';

const traceWithoutCall = (agent, version) => ({
  agent,
  policyId: version.policyId,
  policyVersionId: version.versionId,
  promptVersion: 'sin-llamada',
  isSimulated: false,
});

/** Explicación opcional: el cálculo determinista se entrega aunque la IA falle. */
async function explain(ctx, version, calculation, evidence) {
  try {
    const { output, trace } = await interactions.invoke(ctx, 'cost_advisor', {
      policyId: version.policyId,
      policyVersionId: version.versionId,
      sections: { calculo: JSON.stringify(calculation), evidencia: describe(evidence) },
      simulationInput: { calculation, evidence },
    });
    const verified = verifyCitations(output.citations, evidence);
    const citations = verified ?? [];
    const allowed = [...Object.values(calculation), ...citations.map((c) => c.quote)];
    const clean =
      verified !== null && output.explanation.every((t) => !hasForbiddenLanguage(t) && numbersSupported(t, allowed));
    const status = clean ? 'answered' : 'blocked_by_validator';
    await interactions.record(ctx, { ...trace, status, citations, result: { calculation } });
    return {
      status,
      mode: trace.isSimulated ? 'simulated' : 'live',
      explanation: clean ? output.explanation : [],
      citations,
    };
  } catch (error) {
    if (!(error.status >= 500)) throw error;
    return { status: 'provider_error', mode: 'none', explanation: [], citations: [] };
  }
}

async function explainCost(ctx, input) {
  await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, input.policyId, input.versionId);
  const calculation = finance.estimate(input);
  const evidence = await buildEvidence(ctx, version, {
    types: ['deductible', 'copay', 'limit', 'coverage'],
    ...(input.clauseIds.length > 0 && { clauseIds: input.clauseIds }),
  });
  return { calculation, ...(await explain(ctx, version, calculation, evidence)), disclaimer: COST_DISCLAIMER };
}

/** Los faltantes los determina el código a partir de lo que el titular asoció. */
function splitRequirements(requirements, items, metadata) {
  const assigned = new Map(items.map((item) => [item.requirementClauseId, item.documentId]));
  const provided = [];
  const missing = [];
  for (const item of requirements) {
    const document = metadata.get(assigned.get(item.id));
    const entry = { requirementClauseId: item.id, title: item.title, pageNumber: item.pageNumber, quote: item.text };
    if (document) provided.push({ ...entry, document });
    else missing.push(entry);
  }
  return { provided, missing };
}

async function checkDocuments(ctx, input) {
  await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, input.policyId, input.versionId);
  const requirements = await buildEvidence(ctx, version, { types: ['requirement'] });
  // Solo metadatos propios (categoría y fecha); el contenido de los documentos no se lee.
  const ids = [...new Set(input.items.map((item) => item.documentId).filter(Boolean))];
  const rows = ids.length ? await documents.getOwnDocumentMetadata(ctx, ids) : [];
  const lists = splitRequirements(requirements, input.items, new Map(rows.map((d) => [d.id, d])));
  let notes = [];
  let status = 'insufficient_info';
  let mode = 'none';
  let trace = traceWithoutCall('document_check', version);
  if (requirements.length > 0) {
    const reply = await interactions.invoke(ctx, 'document_check', {
      policyId: version.policyId,
      policyVersionId: version.versionId,
      sections: { tramite: input.procedureType, requisitos: describe(requirements) },
      simulationInput: { evidence: requirements },
    });
    trace = reply.trace;
    mode = trace.isSimulated ? 'simulated' : 'live';
    notes = validatePoints(reply.output.notes, requirements).filter((n) => !hasForbiddenLanguage(n.statement));
    status = 'answered';
  }
  await interactions.record(ctx, {
    ...trace,
    status,
    citations: notes.flatMap((n) => n.citations),
    result: { provided: lists.provided.length, missing: lists.missing.length },
  });
  return { status, mode, ...lists, notes, disclaimer: CHECK_DISCLAIMER };
}

async function checkClaimDocuments(ctx, claimId, items) {
  const claim = await claims.get(ctx, claimId);
  const policy = await policies.getOwnPolicyReference(ctx, claim.policyId);
  if (!policy.activeVersionId) {
    const AppError = require('../../shared/errors/AppError');
    throw new AppError(
      409,
      'POLICY_VERSION_UNAVAILABLE',
      'La póliza no tiene una versión vigente para comprobar requisitos',
    );
  }
  return checkDocuments(ctx, {
    policyId: claim.policyId,
    versionId: policy.activeVersionId,
    procedureType: claim.claimType,
    items,
  });
}

async function financialInsights(ctx, filters) {
  await interactions.assertCanRun(ctx);
  const metrics = await financeService.summary(ctx, filters);
  const { output, trace } = await interactions.invoke(ctx, 'financial_insights', {
    sections: { indicadores_calculados: JSON.stringify(metrics) },
    simulationInput: { metrics },
  });
  const clean =
    !hasForbiddenLanguage(output.summary) &&
    numbersSupported(output.summary, [JSON.stringify(metrics)]) &&
    output.observations.every(
      ({ statement, source }) =>
        !hasForbiddenLanguage(statement) && numbersSupported(statement, [JSON.stringify(metrics[source])]),
    );
  const status = clean ? 'answered' : 'blocked_by_validator';
  const result = clean
    ? { summary: output.summary, observations: output.observations }
    : { summary: 'La explicación se descartó porque no coincide con los indicadores.', observations: [] };
  const interaction = await interactions.record(ctx, { ...trace, status, result });
  return {
    interactionId: interaction.id,
    status,
    mode: trace.isSimulated ? 'simulated' : 'live',
    metrics,
    ...result,
    disclaimer:
      'Orientación informativa. Los movimientos registrados pueden estar incompletos y no constituyen asesoría financiera.',
  };
}

module.exports = { checkClaimDocuments, checkDocuments, explainCost, financialInsights, splitRequirements };
