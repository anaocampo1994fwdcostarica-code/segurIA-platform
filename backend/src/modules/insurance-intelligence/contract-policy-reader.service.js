// Lectura explícita de documentos contractuales propios: propuestas pendientes, sin OCR.
const AppError = require('../../shared/errors/AppError');
const policies = require('../insurance-policies/policy.service');
const contractDocuments = require('../insurance-policies/contract-document.service');
const contractClauses = require('../insurance-policies/contract-clause.service');
const documents = require('../document-management/document.service');
const interactions = require('./interaction.service');
const runtime = require('./agents/runtime');
const { validateReading } = require('./policy-reader.service');
const { redact, quoteMatches } = require('./text-safety');

const MAX_PAGES = 30;
const MAX_CHARS = 60_000;
const MAX_EXPEDIENT_PAGES = 30;
const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const clauseKey = (item) => {
  const slug = item.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80);
  return `${item.clauseType}_${slug || 'sin_titulo'}`.slice(0, 100);
};

async function analyze(ctx, policyId, contractDocumentId) {
  await interactions.assertCanRun(ctx);
  const [policy, sources] = await Promise.all([
    policies.get(ctx, policyId),
    contractDocuments.list(ctx, policyId),
  ]);
  const source = sources.find((item) => item.id === contractDocumentId);
  if (!source) throw missing();
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  if (extracted.pages.length > MAX_PAGES || extracted.characterCount > MAX_CHARS)
    throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El documento supera el límite permitido para la IA');
  if (extracted.characterCount === 0)
    throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'El PDF no tiene texto extraíble (no se usa OCR)');

  const version = {
    policyId: policy.id,
    policyType: policy.policyType,
    policyNumber: policy.policyNumber,
    versionId: source.id,
    versionNumber: 1,
    documentType: source.documentType,
  };
  const pages = extracted.pages.map((page) => ({ pageNumber: page.pageNumber, text: redact(page.text, version) }));
  const outcome = await runtime.runAgent({
    agentId: 'policy_reader', ctx, scope: { version }, input: { pages, characterCount: extracted.characterCount },
    objective: `Analice este documento contractual de tipo ${source.documentType}. Identifique cláusulas verificables; no infiera texto que no aparezca en sus páginas.`,
  });
  const run = outcome.run;
  if (outcome.kind !== 'final')
    return { status: outcome.kind === 'abstention' ? 'insufficient_evidence' : 'needs_review',
      sourceDocumentId: source.id, runId: run.id, mode: run.mode, summary: [], clauses: [] };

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
  const persisted = await contractClauses.recordPolicyReaderProposals(
    ctx, policyId, source.id, run.id, candidates,
  );
  // No se invalida memoria por propuestas: el resolvedor excluye needs_review.
  return {
    status: persisted.length ? 'needs_review' : 'insufficient_evidence', sourceDocumentId: source.id,
    runId: run.id, mode: run.mode, summary: reading.summary, clauses: persisted,
  };
}

// Lectura coordinada de todas las fuentes contractuales confirmadas en una sola ejecución.
// Los números de página virtuales permiten que PolicyReader contraste documentos distintos
// sin perder la referencia a página original ni permitir que una cita cambie de fuente.
async function analyzeExpedient(ctx, policyId) {
  await interactions.assertCanRun(ctx);
  const [policy, sources] = await Promise.all([
    policies.get(ctx, policyId),
    contractDocuments.list(ctx, policyId),
  ]);
  const eligible = sources.filter((source) => source.documentType !== 'unclassified'
    && source.confirmationStatus === 'confirmed');
  if (!eligible.length)
    throw new AppError(409, 'CONTRACT_DOCUMENTS_NOT_CONFIRMED', 'Confirme al menos un documento tipado antes de analizar el expediente');

  const pageMap = new Map();
  const pages = [];
  const sourceRanges = [];
  let characterCount = 0;
  for (const source of eligible) {
    const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
    if (extracted.characterCount === 0)
      throw new AppError(422, 'DOCUMENT_WITHOUT_TEXT', 'Un documento confirmado no tiene texto extraíble (no se usa OCR)');
    if (pages.length + extracted.pages.length > MAX_EXPEDIENT_PAGES
      || characterCount + extracted.characterCount > MAX_CHARS)
      throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El expediente supera el límite permitido para una ejecución de PolicyReader');
    const firstPage = pages.length + 1;
    for (const page of extracted.pages) {
      const virtualPage = pages.length + 1;
      pages.push({ pageNumber: virtualPage, text: redact(page.text, {
        policyId: policy.id, policyType: policy.policyType, policyNumber: policy.policyNumber,
        versionId: source.id, versionNumber: 1, documentType: source.documentType,
      }) });
      pageMap.set(virtualPage, { source, pageNumber: page.pageNumber, rawText: page.text });
    }
    characterCount += extracted.characterCount;
    sourceRanges.push({ documentType: source.documentType, versionLabel: source.versionLabel,
      effectiveFrom: source.effectiveFrom, effectiveTo: source.effectiveTo,
      firstVirtualPage: firstPage, lastVirtualPage: pages.length });
  }

  const version = {
    policyId: policy.id, policyType: policy.policyType, policyNumber: policy.policyNumber,
    versionId: policy.versions[0]?.id ?? eligible[0].id,
    versionNumber: policy.versions[0]?.versionNumber ?? 1,
  };
  const outcome = await runtime.runAgent({
    agentId: 'policy_reader', ctx, scope: { version }, input: { pages, characterCount },
    sections: { fuentes_del_expediente: JSON.stringify(sourceRanges) },
    objective: 'Analice conjuntamente todas las fuentes contractuales confirmadas. Compare cláusulas entre documentos, identifique coincidencias y contradicciones, pero no infiera precedencia legal. Cada cita debe corresponder a la página virtual correcta; las propuestas quedan pendientes de confirmación humana.',
  });
  const run = outcome.run;
  if (outcome.kind !== 'final') return {
    status: outcome.kind === 'abstention' ? 'insufficient_evidence' : 'needs_review',
    runId: run.id, mode: run.mode, sourceCount: eligible.length, summary: [], clauses: [],
  };

  const readPages = pages.filter((page) => run.state.facts.pagesRead?.has(page.pageNumber));
  const reading = validateReading(outcome.output, readPages);
  const bySource = new Map();
  for (const item of reading.clauses) {
    const mapped = pageMap.get(item.pageNumber);
    if (!mapped || item.quote.length > 1000 || !quoteMatches(mapped.rawText, item.quote)) continue;
    const proposal = {
      sourceContractDocumentId: mapped.source.id, clauseKey: clauseKey(item),
      clauseType: item.clauseType, title: item.title, sectionRef: item.sectionRef,
      sourcePage: mapped.pageNumber, sourceQuote: item.quote,
      effectiveFrom: mapped.source.effectiveFrom, effectiveTo: mapped.source.effectiveTo,
      evidenceStatus: 'needs_review', sourceType: 'policy_reader', analysisRunId: run.id,
      recordedByUserId: ctx.userId,
    };
    if (!bySource.has(mapped.source.id)) bySource.set(mapped.source.id, []);
    bySource.get(mapped.source.id).push(proposal);
  }
  const clauses = await contractClauses.recordPolicyReaderProposalBatch(ctx, policyId, run.id,
    [...bySource].map(([sourceContractDocumentId, proposals]) => ({ sourceContractDocumentId, proposals })));
  return {
    status: clauses.length ? 'needs_review' : 'insufficient_evidence', runId: run.id,
    mode: run.mode, sourceCount: eligible.length, summary: reading.summary,
    clauses, excludedDocuments: sources.length - eligible.length,
  };
}

module.exports = { analyze, analyzeExpedient, clauseKey };
