// PolicyReader: lectura y estructuración de una versión de póliza propia.
// El resultado queda en needs_review hasta que el titular lo confirme (ADR 0002).
const { sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const documents = require('../document-management/document.service');
const policies = require('../insurance-policies/policy.service');
const clauses = require('../insurance-policies/clause.service');
const interactions = require('./interaction.service');
const { runAgent } = require('./agents/runtime');
const { getAgent } = require('./agents/definitions');
const memories = require('./agents/memory-policies');
const agentMemory = require('./agent-memory.service');
const outbox = require('./orchestration/outbox');
const { hasForbiddenLanguage, numbersSupported, quoteMatches, redact } = require('./text-safety');

const MAX_PAGES = 30;
const MAX_CHARS = 60_000;

async function getAnalysis(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const [job, list, latest] = await Promise.all([
    documents.getReadingJob(ctx, version.documentId),
    clauses.listForVersion(ctx, policyId, versionId),
    interactions.findLatestResult(ctx, 'policy_reader', versionId),
  ]);
  const pending = list.filter((c) => c.state === 'pending');
  const current = list.filter((c) => c.state === 'current');
  // Reanálisis interrumpido: se informa lo que realmente existe, no un «failed» engañoso (ADR 0033).
  const interrupted = job?.stale === true;
  const status = interrupted
    ? pending.length
      ? 'needs_review'
      : current.length
        ? 'succeeded'
        : 'failed'
    : job?.status;
  return {
    status: status ?? 'not_started',
    attempts: job?.attempts ?? 0,
    errorCode: interrupted ? 'ANALYSIS_INTERRUPTED' : (job?.lastErrorCode ?? null),
    confirmed: status === 'succeeded',
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    mode: latest ? (latest.row.isSimulated ? 'simulated' : 'live') : null,
    // Solo se expone lo ya registrado de la ejecución que produjo este resultado.
    model: latest && !latest.row.isSimulated ? (latest.row.model ?? null) : null,
    analyzedAt: latest ? latest.row.createdAt : null,
    summary: latest?.result.summary ?? [],
    // En revisión se muestra el resultado pendiente; lo vigente (si lo hay) sigue en `currentClauses`
    // y es lo único que consultan Copilot y los agentes hasta confirmar el nuevo.
    clauses: pending.length ? pending : current,
    currentClauses: pending.length ? current : [],
  };
}

/** Descarta lo que no sea cita literal de la página indicada; el resumen depende de lo que quede. */
function validateReading(output, pages) {
  const text = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const kept = new Map();
  output.clauses.forEach((clause, index) => {
    const source = text.get(clause.pageNumber) ?? '';
    if (!quoteMatches(source, clause.quote)) return;
    const amountOk =
      clause.amount !== null && clause.currency !== null && numbersSupported(String(clause.amount), [clause.quote]);
    kept.set(index, {
      ...clause,
      amount: amountOk ? clause.amount : null,
      currency: amountOk ? clause.currency : null,
      title:
        numbersSupported(clause.title, [clause.quote]) && !hasForbiddenLanguage(clause.title)
          ? clause.title
          : clause.quote.slice(0, 80),
      sectionRef: clause.sectionRef && quoteMatches(source, clause.sectionRef) ? clause.sectionRef : null,
    });
  });
  const quotes = (item) => item.clauseIndexes.map((index) => kept.get(index).quote);
  const summary = output.summary
    .filter((item) => item.clauseIndexes.every((index) => kept.has(index)))
    .filter((item) => !hasForbiddenLanguage(item.statement) && numbersSupported(item.statement, quotes(item)))
    .map((item) => ({
      statement: item.statement,
      pages: [...new Set(item.clauseIndexes.map((index) => kept.get(index).pageNumber))],
    }));
  return { clauses: [...kept.values()], summary };
}

async function readRedactedPages(ctx, version) {
  const { pages, characterCount } = await documents.extractOwnPolicyPages(ctx, version.documentId);
  // Los límites se comprueban ANTES de procesar el texto con expresiones regulares.
  if (pages.length > MAX_PAGES || characterCount > MAX_CHARS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El documento supera el límite permitido para la IA');
  return { pages: pages.map((p) => ({ pageNumber: p.pageNumber, text: redact(p.text, version) })), characterCount };
}

/**
 * previous: estado que se conserva si no se obtiene un resultado nuevo ('needs_review' | 'succeeded' | null).
 * @returns {Promise<{ runId: string, interactionId: string }>} la ejecución y la interacción reales
 */
async function runReading(ctx, version, previous, memoryGeneration) {
  const { pages, characterCount } = await readRedactedPages(ctx, version);
  if (characterCount === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no tiene texto extraíble (posible documento escaneado)');

  const { reading, trace, runId } = await readWithAgent(ctx, version, pages, characterCount);
  const found = reading.clauses.length > 0;

  // La llamada externa queda FUERA de la transacción de escritura.
  const interactionId = await sequelize.transaction(async (transaction) => {
    // El resultado nuevo queda PENDIENTE: lo vigente (y la memoria que depende de ello) no cambia
    // hasta que el titular confirme (ADR 0033).
    if (found) await clauses.replacePending(ctx, version.policyId, version.versionId, reading.clauses, transaction);
    const interaction = await interactions.record(
      ctx,
      {
        ...trace,
        status: found ? 'answered' : 'insufficient_info',
        ...(found && { result: { summary: reading.summary } }),
      },
      transaction,
    );
    await documents.finishReadingJob(
      ctx,
      version.documentId,
      {
        status: found ? 'needs_review' : (previous ?? 'failed'),
        errorCode: found ? null : 'NO_CITABLE_CLAUSES',
        pageCount: pages.length,
        characterCount,
      },
      transaction,
    );
    return interaction.id;
  });
  if (found)
    await memories.remember(
      'policy_reader',
      { ctx, scope: { version, memoryGeneration }, input: {} },
      {
        topics: ['lectura de póliza'],
        statements: reading.summary.slice(0, 3).map((item) => item.statement.slice(0, 300)),
        data: { versionNumber: version.versionNumber, pageCount: pages.length, clauses: reading.clauses.length },
      },
      runId,
    );
  return { runId, interactionId };
}

const incomplete = (run) =>
  Object.assign(new AppError(502, 'AI_INVALID_RESPONSE', 'La lectura no se completó dentro de los límites'), {
    usage: run.usage,
  });

/** El agente decide qué leer; solo se aceptan citas de las páginas que realmente leyó. */
async function readWithAgent(ctx, version, pages, characterCount) {
  const agent = getAgent('policy_reader');
  const base = { agent: agent.id, policyId: version.policyId, policyVersionId: version.versionId };
  const started = Date.now();
  let outcome;
  try {
    outcome = await runAgent({
      agentId: agent.id,
      ctx,
      scope: { version },
      input: { pages, characterCount },
      objective: 'Identifique las cláusulas verificables de esta póliza.',
    });
    if (outcome.kind === 'limit' || outcome.kind === 'clarification') throw incomplete(outcome.run);
  } catch (error) {
    await interactions.recordFailure(ctx, { ...base, promptVersion: agent.version }, error, Date.now() - started);
    throw error;
  }
  const { run } = outcome;
  const seen = pages.filter((page) => run.state.facts.pagesRead?.has(page.pageNumber));
  return {
    reading: outcome.kind === 'final' ? validateReading(outcome.output, seen) : { clauses: [], summary: [] },
    runId: run.id,
    trace: {
      ...base,
      promptVersion: agent.version,
      isSimulated: run.mode === 'simulated',
      model: run.model,
      inputTokens: run.usage.input,
      outputTokens: run.usage.output,
      latencyMs: Date.now() - started,
    },
  };
}

/**
 * Análisis con la traza real de la ejecución. `run` es null cuando no hubo lectura nueva (otro proceso
 * ya la tiene o el análisis ya existía): no se inventa un vínculo.
 * @returns {Promise<{ analysis: object, run: { runId: string, interactionId: string } | null }>}
 */
async function analyzeTracked(ctx, policyId, versionId, { reprocess = false } = {}) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { claimed } = await documents.claimReadingJob(ctx, version.documentId, { reprocess });
  let run = null;
  if (claimed) {
    // Se deduce de los datos, no del estado del trabajo: tras un proceso interrumpido el estado
    // quedó en «processing» y no dice qué análisis sigue vigente.
    const existing = await clauses.stateForVersion(ctx, policyId, versionId);
    const previous = existing.hasPending ? 'needs_review' : existing.hasCurrent ? 'succeeded' : null;
    try {
      run = await runReading(ctx, version, previous, memoryGeneration);
    } catch (error) {
      // El intento solo se devuelve si el proveedor no llegó a generar (no hubo gasto).
      // ADR 0035: un rechazo por falta de autorización no envió nada y no debe agotar los intentos.
      const unavailable =
        !(error instanceof AppError) ||
        error.status >= 500 ||
        error.status === 429 ||
        error.code === 'AI_REAL_NOT_AUTHORIZED';
      await documents.finishReadingJob(ctx, version.documentId, {
        status: previous ?? 'failed',
        errorCode: error instanceof AppError ? error.code.slice(0, 40) : 'PROCESSING_ERROR',
        refundAttempt: unavailable && !(error.usage?.output > 0),
      });
      throw error;
    }
  }
  return { analysis: await getAnalysis(ctx, policyId, versionId), run };
}

async function analyze(ctx, policyId, versionId, options) {
  return (await analyzeTracked(ctx, policyId, versionId, options)).analysis;
}

async function confirm(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  // El estado se lee con el documento bloqueado: un reproceso simultáneo no puede intercalarse.
  await sequelize.transaction(async (transaction) => {
    const status = await documents.lockReadingJob(ctx, version.documentId, transaction);
    if (status === 'succeeded') return;
    if (status !== 'needs_review')
      throw new AppError(409, 'ANALYSIS_NOT_READY', 'No hay un análisis pendiente de confirmación');
    const { confirmed, replaced } = await clauses.confirmForVersion(ctx, policyId, versionId, transaction);
    if (confirmed === 0) throw new AppError(409, 'ANALYSIS_NOT_READY', 'No hay un análisis pendiente de confirmación');
    // Intercambio atómico del análisis vigente: lo recordado sobre el anterior ya no vale.
    if (replaced > 0) await agentMemory.invalidateForVersion(ctx, version.versionId, transaction);
    await documents.finishReadingJob(ctx, version.documentId, { status: 'succeeded' }, transaction);
    // ADR 0034: perfil de coberturas y exclusiones; el evento se confirma junto con el análisis.
    await outbox.record(
      ctx,
      'analysis_confirmed',
      { policyId, versionId },
      { transaction, detail: { confirmedAt: new Date().toISOString() } },
    );
  });
  return getAnalysis(ctx, policyId, versionId);
}

/** Texto (minimizado) de una página, para verificar una referencia contra el original. */
async function getPage(ctx, policyId, versionId, pageNumber) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { pages } = await readRedactedPages(ctx, version);
  const page = pages.find((p) => p.pageNumber === pageNumber);
  if (!page) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return { pageNumber, pageCount: pages.length, text: page.text };
}

module.exports = { analyze, analyzeTracked, confirm, getAnalysis, getPage, validateReading };
