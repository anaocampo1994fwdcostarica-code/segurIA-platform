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
const { segmentPages } = require('./policy-reader-segments');
const deterministic = require('./deterministic-reader');
const { confirmationOf } = require('./confirmation');
const { policyData, tableRows, writtenPolicyNumber, writtenValidity } = require('./document-facts');
const benefitUsage = require('../insurance-policies/benefit.service');
const { withUsage } = require('./benefit-overview');
const { SCHEMA: FACTS_SCHEMA, extractFacts } = require('./policy-facts');

/**
 * Única fuente del estado: la consulta y la confirmación usan esta misma regla. Manda lo que
 * existe (cláusulas pendientes o vigentes); el trabajo solo decide mientras hay una lectura viva.
 */
function analysisStatus(job, { hasPending, hasCurrent }) {
  if (job?.status === 'processing' && !job.stale) return 'processing';
  if (hasPending) return 'needs_review';
  if (hasCurrent) return 'succeeded';
  return job ? 'failed' : 'not_started';
}

async function getAnalysis(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const [job, list] = await Promise.all([
    documents.getReadingJob(ctx, version.documentId),
    clauses.listForVersion(ctx, policyId, versionId),
  ]);
  // Con cláusulas a la vista, un reanálisis sin resultado no debe vaciar el resumen anterior.
  const latest = await interactions.findLatestResult(
    ctx,
    'policy_reader',
    versionId,
    list.length ? { status: 'answered' } : {},
  );
  const pending = list.filter((c) => c.state === 'pending');
  const current = list.filter((c) => c.state === 'current');
  const status = analysisStatus(job, { hasPending: pending.length > 0, hasCurrent: current.length > 0 });
  // Reanálisis interrumpido: se informa, y se conserva lo que existía (ADR 0033).
  const interrupted = job?.stale === true;
  return {
    status,
    // Control interno de costo: al asegurado solo se le informa cuando se agota.
    attempts: job?.attempts ?? 0,
    attemptsLimit: documents.MAX_ATTEMPTS,
    attemptsExhausted: job?.attemptsExhausted ?? false,
    errorCode: interrupted ? 'ANALYSIS_INTERRUPTED' : (job?.lastErrorCode ?? null),
    // Mientras corre un reanálisis, lo ya confirmado sigue vigente (ADR 0033).
    confirmed: status === 'succeeded' || (status === 'processing' && current.length > 0 && !pending.length),
    policyVersion: { id: version.versionId, versionNumber: version.versionNumber },
    mode: latest
      ? latest.row.promptVersion?.startsWith('deterministic-reader.')
        ? 'none'
        : latest.row.isSimulated
          ? 'simulated'
          : 'live'
      : null,
    readerVersion: latest?.row.promptVersion ?? null,
    readerStale: Boolean(
      (latest && latest.row.promptVersion !== deterministic.VERSION) ||
      (!latest && (pending.length > 0 || current.length > 0)),
    ),
    // Solo se expone lo ya registrado de la ejecución que produjo este resultado.
    model: latest && !latest.row.isSimulated ? (latest.row.model ?? null) : null,
    analyzedAt: latest ? latest.row.createdAt : null,
    summary: latest?.result.summary ?? [],
    // En revisión se muestra el resultado pendiente; lo vigente (si lo hay) sigue en `currentClauses`
    // y es lo único que consultan Copilot y los agentes hasta confirmar el nuevo.
    clauses: pending.length ? pending : current,
    currentClauses: pending.length ? current : [],
    processing: latest?.result.processing ?? null,
  };
}

/** Descarta lo que no sea cita literal de la página indicada; el resumen depende de lo que quede. */
function validateReading(output, pages) {
  const text = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const kept = new Map();
  output.clauses.forEach((clause, index) => {
    const source = text.get(clause.pageNumber) ?? '';
    if (!quoteMatches(source, clause.quote)) return;
    // Una cifra dentro de un coaseguro suele ser su tope, no un pago fijo: queda solo en la cita.
    const coinsuranceOnly = /coaseguro/i.test(clause.quote) && !/copago/i.test(clause.quote);
    const amountOk =
      !coinsuranceOnly &&
      clause.amount !== null &&
      clause.currency !== null &&
      numbersSupported(String(clause.amount), [clause.quote]);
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
      ...(item.topic && { topic: item.topic }),
      statement: item.statement,
      pages: [...new Set(item.clauseIndexes.map((index) => kept.get(index).pageNumber))],
      sources: item.clauseIndexes.slice(0, 3).map((index) => ({
        pageNumber: kept.get(index).pageNumber,
        quote: kept.get(index).quote,
      })),
    }));
  return { clauses: [...kept.values()], summary };
}

/** El código «reconoce» el segmento si encuentra a la vez coberturas, exclusiones y montos que paga el asegurado. */
function readingScope(pages) {
  const types = new Set(deterministic.readClauses(pages).map((clause) => clause.clauseType));
  const known = types.has('coverage') && types.has('exclusion') && (types.has('deductible') || types.has('copay'));
  return known ? SUPPORT_ONLY : ALL_CLAUSES;
}

/** Añade lo leído por código que el modelo no citó; una misma fila no se muestra dos veces. */
function withDeterministic(modelClauses, pages) {
  const compact = (value) => value.replace(/\s+/g, ' ').trim().toLowerCase();
  const extra = validateReading({ clauses: deterministic.readClauses(pages), summary: [] }, pages).clauses.filter(
    (clause) =>
      !modelClauses.some(
        (other) =>
          other.pageNumber === clause.pageNumber &&
          (compact(other.quote).includes(compact(clause.quote)) ||
            compact(clause.quote).includes(compact(other.quote))),
      ),
  );
  return [...modelClauses, ...extra];
}

// Va en el objetivo y no en las instrucciones del agente: la lectura contractual comparte estas
// últimas y allí el modelo debe entregar todas las cláusulas.
const SUPPORT_ONLY =
  'SegurIA ya extrae las tablas y listas de este segmento: en clauses incluya solo las que respaldan su explicación, como máximo 16. ';
const ALL_CLAUSES = 'Entregue en clauses todas las cláusulas que identifique. ';
const EXPLAIN =
  'En summary explique la póliza a una persona sin conocimientos de seguros, tratándola de usted y con frases cortas, con topic covers (qué cubre), you_pay (cuánto paga la persona), available (topes y cuánto queda disponible) y how_to_use (qué debe hacer para usarla), indicando en clauseIndexes las cláusulas que respaldan cada frase. Use solo cifras que aparezcan en esas citas; no calcule montos ni reste del tope lo ya gastado; no recomiende ni asegure cobertura; omita el topic sobre el que el documento no diga nada.';

async function readRedactedPages(ctx, version) {
  const { pages, characterCount } = await documents.extractOwnPolicyPages(ctx, version.documentId);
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
  const segments = segmentPages(pages);
  const runs = [];
  const clausesByEvidence = new Map();
  const summariesByText = new Map();
  const pagesProcessed = new Set();
  let rootRun = null;
  const started = Date.now();
  for (const segment of segments) {
    const result = await readWithAgent(ctx, version, segment, pages.length, segments.length, rootRun);
    if (!rootRun) rootRun = result.run;
    const readPages = new Set(result.run.state.facts.pagesRead ?? []);
    if (segment.pages.some((page) => !readPages.has(page.pageNumber))) throw incomplete(result.run);
    segment.pages.filter((page) => !page.boundaryContext).forEach((page) => pagesProcessed.add(page.pageNumber));
    runs.push(result.run);
    for (const clause of result.reading.clauses)
      clausesByEvidence.set(`${clause.clauseType}:${clause.pageNumber}:${clause.quote}`, clause);
    for (const item of result.reading.summary) summariesByText.set(`${item.statement}:${item.pages.join(',')}`, item);
  }
  // Con el modelo real, las listas completas las aporta el lector determinista: el modelo explica.
  const modelRead = runs.some((run) => run.mode !== 'simulated') ? [...clausesByEvidence.values()] : null;
  const reading = {
    clauses: modelRead ? withDeterministic(modelRead, pages) : [...clausesByEvidence.values()],
    summary: [...summariesByText.values()],
  };
  const found = reading.clauses.length > 0;
  const runId = rootRun.id;
  const sumUsage = (key) => {
    const values = runs.map((run) => run.usage[key]);
    return values.every(Number.isSafeInteger) ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const trace = {
    agent: rootRun.agent.id,
    policyId: version.policyId,
    policyVersionId: version.versionId,
    promptVersion: rootRun.agent.version,
    isSimulated: runs.every((run) => run.mode === 'simulated'),
    model: runs.find((run) => run.model)?.model ?? null,
    inputTokens: sumUsage('input'),
    outputTokens: sumUsage('output'),
    latencyMs: Date.now() - started,
  };
  const processing = {
    // Origen mixto declarado: cuántas cláusulas aportó el código a una lectura con modelo.
    deterministicClauses: modelRead ? reading.clauses.length - modelRead.length : reading.clauses.length,
    totalPages: pages.length,
    pagesProcessed: pagesProcessed.size,
    pagesWithoutText: pages.filter((page) => page.text.length === 0).length,
    pagesPending: pages.length - pagesProcessed.size,
    pendingPageNumbers: pages.filter((page) => !pagesProcessed.has(page.pageNumber)).map((page) => page.pageNumber),
    segmentsProcessed: segments.length,
    totalSegments: segments.length,
    coverageStatus:
      pagesProcessed.size === pages.length && pages.every((page) => page.text.trim()) ? 'complete' : 'partial',
    coverageReason: pages.some((page) => !page.text.trim())
      ? 'PAGES_WITHOUT_EXTRACTABLE_TEXT'
      : pagesProcessed.size < pages.length
        ? 'PAGES_PENDING'
        : null,
  };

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
        result: {
          summary: reading.summary,
          processing,
          runIds: runs.map((run) => run.id),
          facts: extractFacts(pages, version),
        },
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
  return { runId, interactionId, runIds: runs.map((run) => run.id), processing };
}

const incomplete = (run) =>
  Object.assign(new AppError(502, 'AI_INVALID_RESPONSE', 'La lectura no se completó dentro de los límites'), {
    usage: run.usage,
  });

/** El agente decide qué leer; solo se aceptan citas de las páginas que realmente leyó. */
async function readWithAgent(ctx, version, segment, documentPageCount, segmentCount, parent = null) {
  const agent = getAgent('policy_reader');
  const base = { agent: agent.id, policyId: version.policyId, policyVersionId: version.versionId };
  const started = Date.now();
  let outcome;
  try {
    outcome = await runAgent({
      agentId: agent.id,
      ctx,
      scope: { version },
      ...(parent && { parent }),
      input: {
        pages: segment.pages,
        characterCount: segment.characterCount,
        documentPageCount,
        segmentNumber: segment.index,
        segmentCount,
      },
      objective: `Analice el segmento ${segment.index} de ${segmentCount} del documento completo de ${documentPageCount} páginas (páginas originales ${segment.pages.filter((page) => !page.boundaryContext).at(0).pageNumber}–${segment.pages.filter((page) => !page.boundaryContext).at(-1).pageNumber}). Lea todas las páginas de este segmento. La página marcada como contexto conserva el final del segmento anterior; úsela solo para interpretar cláusulas que continúan. Cite la página original y no infiera información. ${readingScope(segment.pages)}${EXPLAIN}`,
    });
    if (outcome.kind === 'limit' || outcome.kind === 'clarification') throw incomplete(outcome.run);
  } catch (error) {
    await interactions.recordFailure(ctx, { ...base, promptVersion: agent.version }, error, Date.now() - started);
    throw error;
  }
  const { run } = outcome;
  const seen = segment.pages.filter((page) => run.state.facts.pagesRead?.has(page.pageNumber));
  return {
    reading: outcome.kind === 'final' ? validateReading(outcome.output, seen) : { clauses: [], summary: [] },
    run,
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
  const before = await clauses.stateForVersion(ctx, policyId, versionId);
  const { claimed } =
    !reprocess && (before.hasPending || before.hasCurrent)
      ? { claimed: false }
      : await documents.claimReadingJob(ctx, version.documentId, { reprocess });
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

/**
 * El resultado queda pendiente de confirmación: lo vigente no cambia hasta que el titular confirme.
 * Relee el PDF con el parser determinÃ­stico versionado. No consulta consentimiento, cuota ni modelo.
 * El intercambio de clÃ¡usulas y la traza se confirman juntos: si no se obtiene evidencia citables,
 * se conserva intacto el anÃ¡lisis anterior.
 */
async function refreshDeterministic(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { pages, characterCount } = await readRedactedPages(ctx, version);
  if (characterCount === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no tiene texto extraÃ­ble (posible documento escaneado)');

  const extracted = deterministic.readClauses(pages);
  const reading = validateReading({ clauses: extracted, summary: deterministic.outline(extracted) }, pages);
  if (reading.clauses.length === 0)
    throw new AppError(422, 'NO_CITABLE_CLAUSES', 'No encontramos clÃ¡usulas completas para actualizar el anÃ¡lisis');

  const pageNumbers = new Set(pages.filter((page) => page.text.trim()).map((page) => page.pageNumber));
  const processing = {
    deterministicClauses: reading.clauses.length,
    totalPages: pages.length,
    pagesProcessed: pageNumbers.size,
    pagesWithoutText: pages.length - pageNumbers.size,
    pagesPending: pages.length - pageNumbers.size,
    pendingPageNumbers: pages.filter((page) => !page.text.trim()).map((page) => page.pageNumber),
    segmentsProcessed: 0,
    totalSegments: 0,
    coverageStatus: pageNumbers.size === pages.length ? 'complete' : 'partial',
    coverageReason: pageNumbers.size === pages.length ? null : 'PAGES_WITHOUT_EXTRACTABLE_TEXT',
  };
  const started = Date.now();

  await sequelize.transaction(async (transaction) => {
    const job = await documents.lockReadingJob(ctx, version.documentId, transaction);
    if (job?.status === 'processing' && !job.stale)
      throw new AppError(409, 'PROCESSING_IN_PROGRESS', 'La pÃ³liza ya se estÃ¡ analizando');

    await clauses.replacePending(ctx, version.policyId, version.versionId, reading.clauses, transaction);
    await documents
      .finishReadingJob(
        ctx,
        version.documentId,
        {
          status: 'needs_review',
          errorCode: null,
          pageCount: pages.length,
          characterCount,
        },
        transaction,
      )
      .catch((error) => {
        // Versiones antiguas pueden no tener trabajo policy_reading; las clÃ¡usulas siguen siendo la fuente del estado.
        if (error.code !== 'NOT_FOUND') throw error;
      });
    await interactions.record(
      ctx,
      {
        agent: 'policy_reader',
        policyId: version.policyId,
        policyVersionId: version.versionId,
        promptVersion: deterministic.VERSION,
        status: 'answered',
        isSimulated: false,
        model: null,
        inputTokens: null,
        outputTokens: null,
        latencyMs: Date.now() - started,
        result: { summary: reading.summary, processing, facts: extractFacts(pages, version) },
      },
      transaction,
    );
  });
  return getAnalysis(ctx, policyId, versionId);
}

/** clauseId: una cláusula que el titular tenía en pantalla; si ya no está pendiente, cambió el análisis. */
/**
 * Con la lectura ya confirmada, el número del documento queda en la póliza (cifrado) para que los
 * selectores la distingan. Es un complemento: si falla, la confirmación se mantiene.
 */
async function rememberPolicyNumber(ctx, version) {
  try {
    const { pages } = await readRedactedPages(ctx, version);
    const number = version.policyNumber ? null : writtenPolicyNumber(pages);
    if (number) await policies.setNumberIfMissing(ctx, version.policyId, number);
    // La vigencia con fecha completa también se guarda; sin ella Inicio dice «Vigencia sin registrar».
    const validity = writtenValidity(pages);
    if (validity) await policies.setValidityIfMissing(ctx, version.policyId, validity);
  } catch {
    // Sin estos datos la póliza se sigue mostrando como «Sin confirmar» y sin vigencia.
  }
}

async function confirm(ctx, policyId, versionId, { clauseId } = {}) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  // El estado se lee con el documento bloqueado: un reproceso simultáneo no puede intercalarse.
  await sequelize.transaction(async (transaction) => {
    const job = await documents.lockReadingJob(ctx, version.documentId, transaction);
    const list = await clauses.listForVersion(ctx, policyId, versionId, { transaction });
    const pending = list.filter((c) => c.state === 'pending');
    const status = analysisStatus(job, {
      hasPending: pending.length > 0,
      hasCurrent: list.some((c) => c.state === 'current'),
    });
    const shown = pending.length ? pending : list;
    if (clauseId && !shown.some((c) => c.id === clauseId))
      throw new AppError(409, 'ANALYSIS_CHANGED', 'El análisis cambió; revise la versión actual antes de confirmar');
    if (status === 'succeeded') {
      // Un trabajo interrumpido queda coherente con lo que se muestra como confirmado.
      if (job?.status !== 'succeeded')
        await documents.finishReadingJob(ctx, version.documentId, { status: 'succeeded' }, transaction);
      return;
    }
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
  await rememberPolicyNumber(ctx, version);
  return getAnalysis(ctx, policyId, versionId);
}

/**
 * Marca cada cláusula mostrada según se encuentre hoy, literal, en el texto de su página.
 * Es una comprobación local (sin IA) e independiente de la confirmación del titular.
 * Si el documento no se puede leer, ninguna se presenta como verificada.
 */
async function withCitationCheck(ctx, policyId, versionId, analysis) {
  if (!analysis.clauses?.length) return analysis;
  let pages = [];
  let version = {};
  try {
    // Todo dentro del try: tras confirmar, un fallo aquí no puede aparentar que no se confirmó.
    version = await policies.getOwnVersion(ctx, policyId, versionId);
    ({ pages } = await readRedactedPages(ctx, version));
  } catch {
    // No se oculta el análisis: la pantalla advierte en cada cláusula que no se pudo verificar.
  }
  const text = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const rowOf = tableRows(pages);
  return {
    ...analysis,
    // null: no se pudo leer el PDF, que es distinto de «el documento no lo dice».
    documentData: pages.length ? policyData(pages, version) : null,
    clauses: analysis.clauses.map((clause) => {
      const quoteVerified = quoteMatches(text.get(clause.pageNumber) ?? '', clause.quote);
      return { ...clause, quoteVerified, row: quoteVerified ? rowOf(clause) : null };
    }),
  };
}

/** Texto (minimizado) de una página, para verificar una referencia contra el original. */
async function getPage(ctx, policyId, versionId, pageNumber) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { pages } = await readRedactedPages(ctx, version);
  const page = pages.find((p) => p.pageNumber === pageNumber);
  if (!page) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return { pageNumber, pageCount: pages.length, text: page.text };
}

/**
 * Fuente única de los datos de una póliza propia: la estructura guardada al analizarla o, para
 * análisis anteriores que no la tienen, la lectura local del PDF. `annotate` marca cada dato citado
 * como confirmado o pendiente de confirmar.
 */
async function loadPolicyFacts(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const [latest, current] = await Promise.all([
    interactions.findLatestResult(ctx, 'policy_reader', version.versionId, { status: 'answered' }),
    clauses.listForVersion(ctx, policyId, versionId, { scope: 'current' }),
  ]);
  const stored = latest?.result?.facts?.schema === FACTS_SCHEMA ? latest.result.facts : null;
  const facts = stored ?? extractFacts((await readRedactedPages(ctx, version)).pages, version);
  return {
    version,
    versionId: version.versionId,
    facts,
    source: stored ? 'analysis' : 'pdf',
    ...confirmationOf(current),
  };
}

/**
 * «Mis beneficios»: beneficios y coaseguro de la póliza, más lo que la persona registró.
 * Solo consulta: no llama al modelo, no guarda nada y no exige confirmar el análisis.
 */
async function getBenefitOverview(ctx, policyId, versionId) {
  const [data, records] = await Promise.all([
    loadPolicyFacts(ctx, policyId, versionId),
    benefitUsage.usageSummary(ctx, policyId),
  ]);
  return data.annotate(withUsage(data.facts.overview, records));
}

/** Páginas (minimizadas) del PDF vigente, para lecturas locales sin modelo. */
async function readPolicyPages(ctx, policyId, versionId) {
  const version = await policies.getOwnVersion(ctx, policyId, versionId);
  const { pages } = await readRedactedPages(ctx, version);
  return { version, pages };
}

module.exports = {
  EXPLAIN,
  analysisStatus,
  loadPolicyFacts,
  readPolicyPages,
  getBenefitOverview,
  analyze,
  analyzeTracked,
  refreshDeterministic,
  confirm,
  getAnalysis,
  getPage,
  validateReading,
  withCitationCheck,
};
