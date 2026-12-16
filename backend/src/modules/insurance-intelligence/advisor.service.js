// CostAdvisor, DocumentCheck y FinancialInsights como agentes híbridos (ADR 0032): el código
// calcula y decide lo comprobable; el modelo elige qué consultar y explica con verificación.
const policies = require('../insurance-policies/policy.service');
const claims = require('../claims-tracking/claims.service');
const financeService = require('../insurance-finance/finance.service');
const documents = require('../document-management/document.service');
const finance = require('../insurance-finance/cost-calculation.service');
const AppError = require('../../shared/errors/AppError');
const interactions = require('./interaction.service');
const { runAgent } = require('./agents/runtime');
const { getAgent } = require('./agents/definitions');
const { checkExplanation, safeText } = require('./agents/outcome');
const { validatePoints } = require('./agents/shape');
const { splitRequirements } = require('./agents/requirements');
const sources = require('./agents/sources');
const memories = require('./agents/memory-policies');
const { hasForbiddenLanguage, redact, unsupportedNumbers } = require('./text-safety');
const {
  CANONICAL_SOURCE,
  SOURCE_LABELS,
  displayAmounts,
  hasUnknownTechnicalName,
  sanitize,
} = require('./finance-labels');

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

// Fallos tras los que el resultado calculado por el código se entrega sin explicación.
const WITHOUT_EXPLANATION = new Set([
  'AI_PROVIDER_ERROR',
  'AI_INVALID_RESPONSE',
  'AI_TRUNCATED',
  'AI_TIMEOUT',
  'AI_BUSY',
  'AI_BUDGET_EXHAUSTED',
]);

function degraded(error, agentId) {
  // Los indicadores los calcula el código: sin IA real autorizada se entregan sin explicación.
  const unauthorized = agentId === 'financial_insights' && error.code === 'AI_REAL_NOT_AUTHORIZED';
  if (!WITHOUT_EXPLANATION.has(error.code) && !unauthorized) throw error;
  return {
    status: 'provider_error',
    mode: 'none',
    errorCode: error.code,
    notice: `${error.message}. El resultado calculado por SegurIA se muestra sin explicación.`,
  };
}

const INCOMPLETE = 'El resultado calculado por SegurIA se muestra sin explicación completa.';

const activity = (run) => run.state.actions.map(({ tool, label, agent }) => ({ tool, label, agent }));

/**
 * Ejecuta el bucle de un agente híbrido. Un fallo del proveedor no impide entregar el cálculo.
 * @returns {Promise<{ outcome, run, trace, mode } | { failure }>}
 */
async function runHybrid(ctx, agentId, request, base) {
  const started = Date.now();
  const known = { ...base, agent: agentId, promptVersion: getAgent(agentId).version };
  try {
    const outcome = await runAgent({ agentId, ctx, ...request });
    const { run } = outcome;
    const trace = {
      ...known,
      isSimulated: run.mode === 'simulated',
      model: run.model,
      inputTokens: run.usage.input,
      outputTokens: run.usage.output,
      latencyMs: Date.now() - started,
    };
    return { outcome, run, trace, mode: trace.isSimulated ? 'simulated' : 'live' };
  } catch (error) {
    await interactions.recordFailure(ctx, known, error, Date.now() - started);
    return { failure: degraded(error, agentId) };
  }
}

/** Estado y aviso cuando el bucle termina sin respuesta final. */
const unfinished = (outcome) => ({
  status: 'insufficient_info',
  notice: outcome.kind === 'clarification' ? safeText(outcome.question, INCOMPLETE) : INCOMPLETE,
});

async function explainCost(ctx, input) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, input.policyId, input.versionId);
  const calculation = finance.estimate(input);
  const { currency, amount, deductible, copayPercent, copayFixed, limit, clauseIds } = input;
  const scenario = { currency, amount, deductible, copayPercent, copayFixed, limit };
  const reply = (extra) => ({
    calculation,
    explanation: [],
    citations: [],
    activity: [],
    mode: 'none',
    ...extra,
    disclaimer: COST_DISCLAIMER,
  });
  // Sin cláusulas que citar no hay nada que explicar: no se llama al modelo.
  const clauses = await sources.confirmedClauses(ctx, version, ['deductible', 'copay', 'limit', 'coverage']);
  if (!clauses.some((clause) => !input.clauseIds.length || input.clauseIds.includes(clause.id))) {
    const row = await interactions.record(ctx, {
      ...traceWithoutCall('cost_advisor', version),
      status: 'insufficient_info',
      result: { calculation, scenario, explanation: null },
    });
    return reply({ status: 'insufficient_info', interactionId: row.id });
  }
  const scope = { version, memoryGeneration };
  const agentInput = { scenario, clauseIds };
  const result = await runHybrid(
    ctx,
    'cost_advisor',
    {
      scope,
      input: agentInput,
      objective: `Explique este escenario de gasto: ${JSON.stringify(scenario)}`,
      userText: JSON.stringify(scenario),
    },
    { policyId: version.policyId, policyVersionId: version.versionId },
  );
  if (result.failure) return reply(result.failure);
  const { outcome, run, trace, mode } = result;
  if (outcome.kind !== 'final') {
    const state = unfinished(outcome);
    const row = await interactions.record(ctx, {
      ...trace,
      status: state.status,
      result: { calculation, scenario, explanation: null },
    });
    return reply({
      ...state,
      mode,
      stopReason: outcome.stopReason,
      activity: activity(run),
      interactionId: row.id,
      runId: run.id,
    });
  }
  const checked = checkExplanation(outcome.output, run.state.evidence.all(), [calculation]);
  const status = checked.clean ? 'answered' : 'blocked_by_validator';
  // Se guarda la explicación ya validada como puntos citados: es lo que leen las pantallas sin llamar al modelo.
  const points = checked.clean
    ? checked.explanation.map((statement) => ({ statement, citations: checked.citations.slice(0, 4) }))
    : null;
  const row = await interactions.record(ctx, {
    ...trace,
    status,
    citations: checked.citations,
    result: { calculation, scenario, explanation: points },
  });
  if (checked.clean)
    await memories.remember(
      'cost_advisor',
      { ctx, scope, input: agentInput },
      {
        topics: ['escenario de gasto'],
        statements: [],
        clauseIds: checked.citations.map((c) => c.id),
        data: { scenario, calculation },
      },
      run.id,
    );
  const { explanation, citations } = checked;
  return reply({
    status,
    mode,
    stopReason: outcome.stopReason,
    explanation,
    citations,
    activity: activity(run),
    interactionId: row.id,
    runId: run.id,
  });
}

async function checkDocuments(ctx, input) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, input.policyId, input.versionId);
  const requirements = await sources.searchClauses(ctx, version, { types: ['requirement'], limit: 20 });
  // Solo metadatos propios (categoría y fecha); el contenido de los documentos no se lee.
  const ids = [...new Set(input.items.map((item) => item.documentId).filter(Boolean))];
  const rows = ids.length ? await documents.getOwnDocumentMetadata(ctx, ids) : [];
  const lists = splitRequirements(requirements, input.items, new Map(rows.map((d) => [d.id, d])));
  const reply = (extra) => ({
    ...lists,
    notes: [],
    activity: [],
    mode: 'none',
    ...extra,
    disclaimer: CHECK_DISCLAIMER,
  });
  const summary = { provided: lists.provided.length, missing: lists.missing.length };
  // El contenido guardado es la lista completa: las pantallas la leen sin volver a llamar al modelo.
  const stored = (notes) => ({ summary, provided: lists.provided, missing: lists.missing, notes });
  if (requirements.length === 0) {
    const row = await interactions.record(ctx, {
      ...traceWithoutCall('document_check', version),
      status: 'insufficient_info',
      result: stored([]),
    });
    return reply({ status: 'insufficient_info', interactionId: row.id });
  }
  const scope = { version, memoryGeneration };
  const agentInput = { procedureType: input.procedureType, items: input.items };
  const result = await runHybrid(
    ctx,
    'document_check',
    { scope, input: agentInput, objective: `Verifique los requisitos del trámite ${input.procedureType}.` },
    { policyId: version.policyId, policyVersionId: version.versionId },
  );
  // Un fallo del proveedor ya quedó registrado.
  if (result.failure) return reply(result.failure);
  const { outcome, run, trace, mode } = result;
  const notes =
    outcome.kind === 'final'
      ? validatePoints(outcome.output.notes, run.state.evidence.all()).filter((n) => !hasForbiddenLanguage(n.statement))
      : [];
  // Sin haber consultado los requisitos no hay respuesta que dar por buena.
  let state = unfinished(outcome);
  if (outcome.kind === 'final')
    state = run.state.evidence.all().length ? { status: 'answered' } : { status: 'insufficient_info' };
  const row = await interactions.record(ctx, {
    ...trace,
    status: state.status,
    citations: notes.flatMap((n) => n.citations),
    result: stored(notes),
  });
  if (state.status === 'answered') {
    const titles = (list) => list.map((item) => redact(item.title, version));
    await memories.remember(
      'document_check',
      { ctx, scope, input: agentInput },
      {
        topics: ['verificación documental'],
        statements: [],
        data: {
          procedureType: input.procedureType,
          missing: titles(lists.missing),
          provided: titles(lists.provided),
        },
      },
      run.id,
    );
  }
  return reply({
    ...state,
    mode,
    stopReason: outcome.stopReason,
    notes,
    activity: activity(run),
    interactionId: row.id,
    runId: run.id,
  });
}

async function checkClaimDocuments(ctx, claimId, items) {
  const claim = await claims.get(ctx, claimId);
  const policy = await policies.getOwnPolicyReference(ctx, claim.policyId);
  if (!policy.activeVersionId)
    throw new AppError(
      409,
      'POLICY_VERSION_UNAVAILABLE',
      'La póliza no tiene una versión vigente para comprobar requisitos',
    );
  return checkDocuments(ctx, {
    policyId: claim.policyId,
    versionId: policy.activeVersionId,
    procedureType: claim.claimType,
    items,
  });
}

const INSIGHTS_DISCLAIMER =
  'Orientación informativa. Los movimientos registrados pueden estar incompletos y no constituyen asesoría financiera.';

// Un porcentaje sería un cálculo propio del modelo: este agente solo cita montos ya calculados.
const PERCENTAGE = /%|\bpor\s?ciento\b|\bporcentaje\b/i;

/**
 * Solo constan las cifras que el código calculó para esta ejecución, y el texto no puede traer nombres
 * internos: los conocidos (totalOutflow, out_of_pocket…) se reemplazan por su rótulo en español y un
 * identificador técnico desconocido descarta la explicación.
 *
 * Una cifra es válida si consta en los indicadores calculados (por moneda o por mes, sin importar cuál
 * fuente cite la observación: todas las cifras las calculó el código) o si es un conteo que el propio código
 * conoce: cuántas monedas y cuántos meses hay en los indicadores. Ninguna otra cifra se admite. Si se
 * descarta, el motivo (cuántos puntos y qué cifras no constan) queda en el resultado guardado y cifrado.
 *
 * Ya validado, el texto se muestra con el formato de pantalla (₡110 000,00): cada monto que coincide con un
 * indicador calculado se reescribe sin cambiar su valor (displayAmounts); lo demás queda tal cual.
 */
function checkInsights(output, known, metrics = known[0]) {
  // El modelo ve «por_moneda» y «por_mes»; lo guardado y la interfaz usan currencies y monthly.
  const pick = (data, source) => data[source] ?? data[SOURCE_LABELS[source]];
  const indicators = known.flatMap((data) => [pick(data, 'currencies'), pick(data, 'monthly')]);
  // Conteos propios del código: «seis meses» escritos con dígitos no deben descartar una explicación correcta.
  const counts = indicators.filter(Array.isArray).map((rows) => String(rows.length));
  const allowed = [...indicators.map((rows) => JSON.stringify(rows)), counts.join(' ')];
  const reasons = { forbidden_language: 0, technical_name: 0, percentage: 0, number_unsupported: 0 };
  const unsupported = new Set();
  const review = (original) => {
    const text = sanitize(original);
    if (hasForbiddenLanguage(text)) reasons.forbidden_language += 1;
    if (hasUnknownTechnicalName(original)) reasons.technical_name += 1;
    if (PERCENTAGE.test(text)) reasons.percentage += 1;
    const missing = unsupportedNumbers(text, allowed);
    if (missing.length) {
      reasons.number_unsupported += 1;
      for (const number of missing) unsupported.add(number);
    }
    return text;
  };
  const summary = review(output.summary);
  const observations = output.observations.map(({ statement, source }) => ({
    statement: review(statement),
    source: CANONICAL_SOURCE[source] ?? source,
  }));
  const clean = Object.values(reasons).every((count) => count === 0);
  const shown = (text) => displayAmounts(text, metrics);
  return clean
    ? {
        status: 'answered',
        summary: shown(summary),
        observations: observations.map((item) => ({ ...item, statement: shown(item.statement) })),
      }
    : {
        status: 'blocked_by_validator',
        summary: 'La explicación se descartó porque no coincide con los indicadores.',
        observations: [],
        // Solo cantidades y las cifras que no constan: nunca el texto generado.
        blocked: { ...reasons, unsupportedNumbers: [...unsupported].slice(0, 12) },
      };
}

async function financialInsights(ctx, filters) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const scope = { memoryGeneration };
  const metrics = await financeService.summary(ctx, filters);
  const empty = { metrics, observations: [], activity: [], disclaimer: INSIGHTS_DISCLAIMER };
  // Sin movimientos no hay indicadores que explicar: no se llama al modelo.
  if (metrics.currencies.length === 0 && metrics.monthly.length === 0) {
    const summary = 'No hay movimientos registrados para el periodo y los filtros seleccionados.';
    const interaction = await interactions.record(ctx, {
      agent: 'financial_insights',
      promptVersion: 'sin-llamada',
      isSimulated: false,
      status: 'insufficient_info',
      result: { summary, observations: [], metrics, filters },
    });
    return { ...empty, interactionId: interaction.id, status: 'insufficient_info', mode: 'none', summary };
  }
  const agentInput = { filters };
  const result = await runHybrid(
    ctx,
    'financial_insights',
    { scope, input: agentInput, objective: 'Explique mis indicadores de gastos y abonos del periodo solicitado.' },
    {},
  );
  if (result.failure) return { ...empty, ...result.failure, summary: '' };
  const { outcome, run, trace, mode } = result;
  let shaped;
  if (outcome.kind === 'final')
    shaped = checkInsights(outcome.output, [metrics, ...(run.state.facts.indicators ?? [])]);
  else {
    const { status, notice } = unfinished(outcome);
    shaped = { status, summary: notice, observations: [] };
  }
  const { status, ...content } = shaped;
  const interaction = await interactions.record(ctx, { ...trace, status, result: { ...content, metrics, filters } });
  if (status === 'answered')
    await memories.remember(
      'financial_insights',
      { ctx, scope, input: agentInput },
      {
        topics: ['indicadores financieros'],
        statements: [content.summary.slice(0, 300)],
        data: { filters, currencies: metrics.currencies },
      },
      run.id,
    );
  return {
    interactionId: interaction.id,
    status,
    mode,
    metrics,
    ...content,
    stopReason: outcome.stopReason,
    activity: activity(run),
    runId: run.id,
    disclaimer: INSIGHTS_DISCLAIMER,
  };
}

module.exports = {
  CHECK_DISCLAIMER,
  COST_DISCLAIMER,
  INSIGHTS_DISCLAIMER,
  checkClaimDocuments,
  checkDocuments,
  explainCost,
  financialInsights,
  splitRequirements,
};
