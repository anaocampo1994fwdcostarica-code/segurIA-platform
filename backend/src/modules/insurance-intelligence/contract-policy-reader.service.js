// Lectura explícita de documentos contractuales propios: propuestas pendientes, sin OCR.
const AppError = require('../../shared/errors/AppError');
const policies = require('../insurance-policies/policy.service');
const contractDocuments = require('../insurance-policies/contract-document.service');
const contractClauses = require('../insurance-policies/contract-clause.service');
const documents = require('../document-management/document.service');
const interactions = require('./interaction.service');
const runtime = require('./agents/runtime');
const { getAgent } = require('./agents/definitions');
const { validateReading } = require('./policy-reader.service');
const { redact, quoteMatches } = require('./text-safety');

const MAX_PAGES = 30;
const MAX_CHARS = 60_000;
const MAX_EXPEDIENT_PAGES = 30;
const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const clauseKey = (item) => {
  const slug = item.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  return `${item.clauseType}_${slug || 'sin_titulo'}`.slice(0, 100);
};

// Un documento contractual no es una versión de la póliza: la ejecución se atribuye a la póliza y
// versionId queda nulo, porque agent_runs y ai_interactions lo exigen como versión real o nada.
const contractScope = (policy) => ({
  policyId: policy.id,
  policyType: policy.policyType,
  policyNumber: policy.policyNumber,
  versionId: null,
  versionNumber: 1,
});

const AGENT = 'policy_reader';

// Si el modelo ya había decidido algo, el documento salió hacia el proveedor: queda registrado sea cual
// sea el error, con el consumo acumulado. Antes de la primera llamada rigen las reglas comunes.
function recordRunFailure(ctx, base, sourceContractDocumentIds, error, latencyMs) {
  const run = error.agentRun;
  const trace = { ...base, result: { runId: run?.id ?? null, sourceContractDocumentIds } };
  if (!run?.state.decisions) return interactions.recordFailure(ctx, trace, error, latencyMs);
  return interactions.record(ctx, {
    ...trace,
    isSimulated: run.mode === 'simulated',
    model: run.model,
    inputTokens: run.usage.input,
    outputTokens: run.usage.output,
    latencyMs,
    status: 'provider_error',
    errorCode: error instanceof AppError ? error.code : 'AI_RUN_FAILED',
  });
}

// Ejecuta el motor y prepara el rastro para el historial. Cada análisis solicitado deja su propio
// registro; las fuentes leídas van dentro del resultado cifrado.
async function execute(ctx, policyId, sourceContractDocumentIds, args) {
  const started = Date.now();
  const base = { agent: AGENT, policyId, policyVersionId: null, promptVersion: getAgent(AGENT).version };
  let outcome;
  try {
    outcome = await runtime.runAgent({ agentId: AGENT, ctx, ...args });
  } catch (error) {
    // El registro del fallo nunca sustituye al error original.
    await recordRunFailure(ctx, base, sourceContractDocumentIds, error, Date.now() - started).catch(() => {});
    throw error;
  }
  const { run } = outcome;
  return {
    outcome,
    run,
    trace: {
      ...base,
      isSimulated: run.mode === 'simulated',
      model: run.model,
      inputTokens: run.usage.input,
      outputTokens: run.usage.output,
      latencyMs: Date.now() - started,
    },
    result: { runId: run.id, sourceContractDocumentIds },
  };
}

// Escribe el historial junto con las propuestas. Si el guardado falla no queda nada a medias, el
// fallo se registra aparte y el log no recibe la consulta SQL, que llevaría texto de la póliza.
async function persist(ctx, execution, write) {
  try {
    return await write();
  } catch (error) {
    const known = error instanceof AppError;
    const errorCode = known ? error.code : 'PERSISTENCE_FAILED';
    const failure = { ...execution.trace, status: 'provider_error', errorCode, result: execution.result };
    await interactions.record(ctx, failure).catch(() => {});
    if (known) throw error;
    // eslint-disable-next-line no-console -- solo identificador y tipo de error, sin datos del titular
    console.error(`[ia] no se guardó el análisis contractual ${execution.run.id}: ${error.name}`);
    throw new AppError(500, 'PERSISTENCE_FAILED', 'No se pudo guardar el análisis');
  }
}

const answered = (ctx, execution, summary) => (transaction, rows) =>
  interactions.record(
    ctx,
    {
      ...execution.trace,
      status: rows.length ? 'answered' : 'insufficient_info',
      result: { ...execution.result, summary },
    },
    transaction,
  );

// Sin respuesta final no hay propuestas: la abstención es falta de información; un límite o una
// aclaración son una ejecución que no se completó.
const unfinished = (ctx, execution) =>
  persist(ctx, execution, () =>
    interactions.record(ctx, {
      ...execution.trace,
      ...(execution.outcome.kind === 'abstention'
        ? { status: 'insufficient_info' }
        : { status: 'provider_error', errorCode: 'AI_INVALID_RESPONSE' }),
      result: execution.result,
    }),
  );

async function analyze(ctx, policyId, contractDocumentId) {
  await interactions.assertCanRun(ctx);
  const [policy, sources] = await Promise.all([policies.get(ctx, policyId), contractDocuments.list(ctx, policyId)]);
  const source = sources.find((item) => item.id === contractDocumentId);
  if (!source) throw missing();
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  if (extracted.pages.length > MAX_PAGES || extracted.characterCount > MAX_CHARS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El documento supera el límite permitido para la IA');
  if (extracted.characterCount === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no tiene texto extraíble (no se usa OCR)');

  const version = { ...contractScope(policy), documentType: source.documentType };
  const pages = extracted.pages.map((page) => ({ pageNumber: page.pageNumber, text: redact(page.text, version) }));
  const execution = await execute(ctx, policy.id, [source.id], {
    scope: { version },
    input: { pages, characterCount: extracted.characterCount },
    objective: `Analice este documento contractual de tipo ${source.documentType}. Identifique cláusulas verificables; no infiera texto que no aparezca en sus páginas.`,
  });
  const { outcome, run } = execution;
  if (outcome.kind !== 'final') {
    await unfinished(ctx, execution);
    return {
      status: outcome.kind === 'abstention' ? 'insufficient_evidence' : 'needs_review',
      sourceDocumentId: source.id,
      runId: run.id,
      mode: run.mode,
      summary: [],
      clauses: [],
    };
  }

  const readPages = pages.filter((page) => run.state.facts.pagesRead?.has(page.pageNumber));
  const reading = validateReading(outcome.output, readPages);
  const rawPages = new Map(extracted.pages.map((page) => [page.pageNumber, page.text]));
  const candidates = reading.clauses
    .filter((item) => item.quote.length <= 1000 && quoteMatches(rawPages.get(item.pageNumber) ?? '', item.quote))
    .map((item) => ({
      sourceContractDocumentId: source.id,
      clauseKey: clauseKey(item),
      clauseType: item.clauseType,
      title: item.title,
      sectionRef: item.sectionRef,
      sourcePage: item.pageNumber,
      sourceQuote: item.quote,
      effectiveFrom: source.effectiveFrom,
      effectiveTo: source.effectiveTo,
      evidenceStatus: 'needs_review',
      sourceType: 'policy_reader',
      analysisRunId: run.id,
      recordedByUserId: ctx.userId,
    }));
  const persisted = await persist(ctx, execution, () =>
    contractClauses.recordPolicyReaderProposals(ctx, policyId, source.id, run.id, candidates, {
      onWrite: answered(ctx, execution, reading.summary),
    }),
  );
  // No se invalida memoria por propuestas: el resolvedor excluye needs_review.
  return {
    status: persisted.length ? 'needs_review' : 'insufficient_evidence',
    sourceDocumentId: source.id,
    runId: run.id,
    mode: run.mode,
    summary: reading.summary,
    clauses: persisted,
  };
}

// Lectura coordinada de todas las fuentes contractuales confirmadas en una sola ejecución.
// Los números de página virtuales permiten que PolicyReader contraste documentos distintos
// sin perder la referencia a página original ni permitir que una cita cambie de fuente.
async function analyzeExpedient(ctx, policyId) {
  await interactions.assertCanRun(ctx);
  const [policy, sources] = await Promise.all([policies.get(ctx, policyId), contractDocuments.list(ctx, policyId)]);
  const eligible = sources.filter(
    (source) => source.documentType !== 'unclassified' && source.confirmationStatus === 'confirmed',
  );
  if (!eligible.length)
    throw new AppError(
      409,
      'CONTRACT_DOCUMENTS_NOT_CONFIRMED',
      'Confirme al menos un documento tipado antes de analizar el expediente',
    );

  const pageMap = new Map();
  const pages = [];
  const sourceRanges = [];
  let characterCount = 0;
  for (const source of eligible) {
    const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
    if (extracted.characterCount === 0)
      throw new AppError(
        422,
        'DOCUMENT_WITHOUT_TEXT',
        'Un documento confirmado no tiene texto extraíble (no se usa OCR)',
      );
    if (
      pages.length + extracted.pages.length > MAX_EXPEDIENT_PAGES ||
      characterCount + extracted.characterCount > MAX_CHARS
    )
      throw new AppError(
        422,
        'AI_INPUT_TOO_LARGE',
        'El expediente supera el límite permitido para una ejecución de PolicyReader',
      );
    const firstPage = pages.length + 1;
    for (const page of extracted.pages) {
      const virtualPage = pages.length + 1;
      pages.push({ pageNumber: virtualPage, text: redact(page.text, contractScope(policy)) });
      pageMap.set(virtualPage, { source, pageNumber: page.pageNumber, rawText: page.text });
    }
    characterCount += extracted.characterCount;
    sourceRanges.push({
      documentType: source.documentType,
      versionLabel: source.versionLabel,
      effectiveFrom: source.effectiveFrom,
      effectiveTo: source.effectiveTo,
      firstVirtualPage: firstPage,
      lastVirtualPage: pages.length,
    });
  }

  const version = contractScope(policy);
  const execution = await execute(
    ctx,
    policy.id,
    eligible.map((source) => source.id),
    {
      scope: { version },
      input: { pages, characterCount },
      sections: { fuentes_del_expediente: JSON.stringify(sourceRanges) },
      objective:
        'Analice conjuntamente todas las fuentes contractuales confirmadas. Compare cláusulas entre documentos, identifique coincidencias y contradicciones, pero no infiera precedencia legal. Cada cita debe corresponder a la página virtual correcta; las propuestas quedan pendientes de confirmación humana.',
    },
  );
  const { outcome, run } = execution;
  if (outcome.kind !== 'final') {
    await unfinished(ctx, execution);
    return {
      status: outcome.kind === 'abstention' ? 'insufficient_evidence' : 'needs_review',
      runId: run.id,
      mode: run.mode,
      sourceCount: eligible.length,
      summary: [],
      clauses: [],
    };
  }

  const readPages = pages.filter((page) => run.state.facts.pagesRead?.has(page.pageNumber));
  const reading = validateReading(outcome.output, readPages);
  const bySource = new Map();
  for (const item of reading.clauses) {
    const mapped = pageMap.get(item.pageNumber);
    if (!mapped || item.quote.length > 1000 || !quoteMatches(mapped.rawText, item.quote)) continue;
    const proposal = {
      sourceContractDocumentId: mapped.source.id,
      clauseKey: clauseKey(item),
      clauseType: item.clauseType,
      title: item.title,
      sectionRef: item.sectionRef,
      sourcePage: mapped.pageNumber,
      sourceQuote: item.quote,
      effectiveFrom: mapped.source.effectiveFrom,
      effectiveTo: mapped.source.effectiveTo,
      evidenceStatus: 'needs_review',
      sourceType: 'policy_reader',
      analysisRunId: run.id,
      recordedByUserId: ctx.userId,
    };
    if (!bySource.has(mapped.source.id)) bySource.set(mapped.source.id, []);
    bySource.get(mapped.source.id).push(proposal);
  }
  const batches = [...bySource].map(([sourceContractDocumentId, proposals]) => ({
    sourceContractDocumentId,
    proposals,
  }));
  const clauses = await persist(ctx, execution, () =>
    contractClauses.recordPolicyReaderProposalBatch(ctx, policyId, run.id, batches, {
      onWrite: answered(ctx, execution, reading.summary),
    }),
  );
  return {
    status: clauses.length ? 'needs_review' : 'insufficient_evidence',
    runId: run.id,
    mode: run.mode,
    sourceCount: eligible.length,
    summary: reading.summary,
    clauses,
    excludedDocuments: sources.length - eligible.length,
  };
}

module.exports = { analyze, analyzeExpedient, clauseKey };
