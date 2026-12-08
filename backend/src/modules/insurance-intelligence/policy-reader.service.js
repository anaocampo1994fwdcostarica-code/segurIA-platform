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
  return {
    status: job?.status ?? 'not_started',
    attempts: job?.attempts ?? 0,
    errorCode: job?.lastErrorCode ?? null,
    confirmed: job?.status === 'succeeded',
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    mode: latest ? (latest.row.isSimulated ? 'simulated' : 'live') : null,
    summary: latest?.result.summary ?? [],
    clauses: list,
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

async function runReading(ctx, version, hadReview, memoryGeneration) {
  const { pages, characterCount } = await readRedactedPages(ctx, version);
  if (characterCount === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no tiene texto extraíble (posible documento escaneado)');

  const { reading, trace, runId } = await readWithAgent(ctx, version, pages, characterCount);
  const found = reading.clauses.length > 0;

  // La llamada externa queda FUERA de la transacción de escritura.
  await sequelize.transaction(async (transaction) => {
    if (found) await clauses.replaceUnconfirmed(ctx, version.policyId, version.versionId, reading.clauses, transaction);
    await interactions.record(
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
        status: found || hadReview ? 'needs_review' : 'failed',
        errorCode: found ? null : 'NO_CITABLE_CLAUSES',
        pageCount: pages.length,
        characterCount,
      },
      transaction,
    );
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

async function analyze(ctx, policyId, versionId, { reprocess = false } = {}) {
  const memoryGeneration = await interactions.assertCanRun(ctx);
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { claimed, hadReview = false } = await documents.claimReadingJob(ctx, version.documentId, { reprocess });
  if (claimed) {
    try {
      await runReading(ctx, version, hadReview, memoryGeneration);
    } catch (error) {
      // El intento solo se devuelve si el proveedor no llegó a generar (no hubo gasto).
      const unavailable = !(error instanceof AppError) || error.status >= 500 || error.status === 429;
      await documents.finishReadingJob(ctx, version.documentId, {
        status: hadReview ? 'needs_review' : 'failed',
        errorCode: error instanceof AppError ? error.code.slice(0, 40) : 'PROCESSING_ERROR',
        refundAttempt: unavailable && !(error.usage?.output > 0),
      });
      throw error;
    }
  }
  return getAnalysis(ctx, policyId, versionId);
}

async function confirm(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  // El estado se lee con el documento bloqueado: un reproceso simultáneo no puede intercalarse.
  await sequelize.transaction(async (transaction) => {
    const status = await documents.lockReadingJob(ctx, version.documentId, transaction);
    if (status === 'succeeded') return;
    if (status !== 'needs_review')
      throw new AppError(409, 'ANALYSIS_NOT_READY', 'No hay un análisis pendiente de confirmación');
    await clauses.confirmForVersion(ctx, policyId, versionId, transaction);
    await documents.finishReadingJob(ctx, version.documentId, { status: 'succeeded' }, transaction);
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

module.exports = { analyze, confirm, getAnalysis, getPage, validateReading };
