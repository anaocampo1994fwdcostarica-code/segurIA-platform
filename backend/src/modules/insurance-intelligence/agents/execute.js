// Ejecución de un agente que responde con citas: precondición, bucle, validación, historial
// cifrado y memoria episódica. Es la única vía de los agentes conversacionales y de póliza.
const interactions = require('../interaction.service');
const { keywords, redact } = require('../text-safety');
const { getAgent } = require('./definitions');
const { runAgent } = require('./runtime');
const { settle } = require('./outcome');
const { NO_GUARANTEE_NOTICE, requestsGuaranteedPayout } = require('../safety-intents');
const { emptyResult } = require('./shape');
const sources = require('./sources');
const memories = require('./memory-policies');

/** Sin fuentes candidatas no hay nada que el agente pueda consultar: no se llama al modelo. */
async function hasSources(ctx, agent, version, question) {
  if ((await sources.confirmedClauses(ctx, version, agent.clauseTypes)).length > 0) return true;
  if (
    agent.tools.includes('consultar_beneficios_contratados') &&
    (await require('../../insurance-policies/benefit.service').list(ctx, version.policyId)).length > 0
  )
    return true;
  if (!agent.tools.includes('consultar_conocimiento')) return false;
  return (await sources.searchKnowledge(ctx, version, { query: question })).length > 0;
}

/** Guarda solo lo que superó la validación de citas, nunca afirmaciones del usuario. */
async function rememberAnswer(ctx, agentId, scope, question, points, runId) {
  const citations = points.flatMap((point) => point.citations);
  // La memoria actual revalida cláusulas y Knowledge, pero no la vigencia de beneficios.
  const ids = (type) => [...new Set(citations.filter((c) => c.type === type).map((c) => c.id))];
  const benefitIds = ids('benefit');
  const contractAsOf = benefitIds.length ? scope.contractAsOf : undefined;
  if (benefitIds.length && !contractAsOf) return;
  const content = {
    topics: [...keywords(question)].slice(0, 8),
    statements: points.slice(0, 3).map((point) => point.statement.slice(0, 300)),
    clauseIds: ids('clause'),
    articleIds: ids('knowledge'),
    benefitIds,
    ...(contractAsOf && { contractAsOf }),
  };
  await memories.remember(agentId, { ctx, scope, input: {} }, content, runId);
}

async function execute(ctx, agentId, { scope, question, sections, userHistory = [] }) {
  const agent = getAgent(agentId);
  const { version } = scope;
  const objective = redact(question, version);
  const base = { agent: agentId, policyId: version.policyId, policyVersionId: version.versionId };
  let shaped = { status: 'insufficient_info', result: emptyResult() };
  let trace = { ...base, promptVersion: 'sin-llamada', isSimulated: false };
  let outcome = null;

  if (await hasSources(ctx, agent, version, objective)) {
    const started = Date.now();
    try {
      outcome = await runAgent({ agentId, ctx, scope, objective, sections, userText: objective, userHistory });
    } catch (error) {
      await interactions.recordFailure(ctx, { ...base, promptVersion: agent.version }, error, Date.now() - started);
      throw error;
    }
    const { run } = outcome;
    trace = {
      ...base,
      promptVersion: run.mode === 'none' ? 'sin-llamada' : agent.version,
      isSimulated: run.mode === 'simulated',
      model: run.model,
      inputTokens: run.usage.input,
      outputTokens: run.usage.output,
      latencyMs: Date.now() - started,
    };
    shaped = settle(outcome);
  }
  // La advertencia no depende de que el modelo la repita (tampoco tras delegar).
  if (requestsGuaranteedPayout(objective)) shaped.result.needsConfirmation.push(NO_GUARANTEE_NOTICE);

  const { status, result, clarification } = shaped;
  const citations = result.points.flatMap((point) => point.citations);
  const row = await interactions.record(ctx, { ...trace, status, result, citations });
  if (status === 'answered') {
    const memoryScope = { ...scope, contractAsOf: outcome?.run.state.facts.contractAsOf };
    await rememberAnswer(ctx, agentId, memoryScope, objective, result.points, outcome.run.id);
  }

  return {
    interactionId: row.id,
    outcome,
    status,
    result,
    mode: outcome ? (outcome.run.mode === 'none' ? 'none' : trace.isSimulated ? 'simulated' : 'live') : 'none',
    ...(clarification && { clarification }),
    // Solo un resultado validado muestra el cálculo, junto con los valores que se usaron.
    ...(status === 'answered' &&
      outcome?.run.state.facts.calculation && {
        calculation: outcome.run.state.facts.calculation,
        scenario: outcome.run.state.facts.scenario,
      }),
    // Cómo terminó el bucle (final, aclaración, abstención o un límite).
    ...(outcome && { stopReason: outcome.stopReason }),
    // Acciones verificables para la interfaz; nunca razonamiento del modelo.
    activity: outcome
      ? outcome.run.state.actions.map(({ tool, label, agent: by }) => ({ tool, label, agent: by }))
      : [],
  };
}

module.exports = { execute };
