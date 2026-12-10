const { Op, UniqueConstraintError } = require('sequelize');
const { PolicyContractClause, sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const contractDocuments = require('./contract-document.service');
const resolution = require('./contract-resolution.service');
const documents = require('../document-management/document.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const normalize = (value) => String(value).replace(/\s+/g, ' ').trim();

const inTransaction = (write, onWrite) =>
  sequelize.transaction(async (transaction) => {
    const rows = await write(transaction);
    await onWrite?.(transaction, rows);
    return rows;
  });

async function add(ctx, policyId, input) {
  const sources = await contractDocuments.list(ctx, policyId);
  const source = sources.find((item) => item.id === input.sourceContractDocumentId);
  if (!source) throw missing();
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  const page = extracted.pages.find((item) => item.pageNumber === input.sourcePage);
  if (!page?.text || !normalize(page.text).includes(normalize(input.sourceQuote)))
    throw new AppError(400, 'QUOTE_NOT_VERIFIED', 'La cita no coincide con la página del documento');
  if (input.sectionRef && !normalize(page.text).includes(normalize(input.sectionRef)))
    throw new AppError(400, 'SECTION_NOT_VERIFIED', 'La referencia de cláusula no consta en la página');
  try {
    const row = await sequelize.transaction(async (transaction) => {
      const clause = await PolicyContractClause.create(
        {
          ...input,
          policyId,
          ownerUserId: ctx.userId,
          recordedByUserId: ctx.userId,
          evidenceStatus: 'literal_verified',
          sourceType: 'manual',
          analysisRunId: null,
        },
        { transaction },
      );
      await agentMemory.invalidateForPolicy(ctx, policyId, transaction);
      return clause;
    });
    return row.toJSON();
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'CLAUSE_ALREADY_RECORDED', 'La cláusula ya consta en este documento');
    throw error;
  }
}

// `onWrite(transaction, filas)` escribe en la misma transacción lo que depende de las propuestas
// (el historial de IA); se llama aunque no haya ninguna propuesta.
async function recordPolicyReaderProposals(
  ctx,
  policyId,
  sourceContractDocumentId,
  runId,
  proposals,
  { onWrite } = {},
) {
  const sources = await contractDocuments.list(ctx, policyId);
  const source = sources.find((item) => item.id === sourceContractDocumentId);
  if (!source) throw missing();
  const write = async (transaction) => {
    if (proposals.length === 0) return [];
    await PolicyContractClause.bulkCreate(
      proposals.map((proposal) => ({
        ...proposal,
        policyId,
        ownerUserId: ctx.userId,
        sourceContractDocumentId,
        evidenceStatus: 'needs_review',
        sourceType: 'policy_reader',
        analysisRunId: runId,
        recordedByUserId: ctx.userId,
      })),
      { transaction, ignoreDuplicates: true },
    );
    const rows = await PolicyContractClause.findAll({
      where: {
        sourceContractDocumentId,
        [Op.or]: proposals.map(({ clauseKey, sourcePage, sourceQuote }) => ({ clauseKey, sourcePage, sourceQuote })),
      },
      order: [
        ['sourcePage', 'ASC'],
        ['clauseKey', 'ASC'],
      ],
      transaction,
    });
    return rows.map((row) => row.toJSON());
  };
  return inTransaction(write, onWrite);
}

async function recordPolicyReaderProposalBatch(ctx, policyId, runId, batches, { onWrite } = {}) {
  const sources = await contractDocuments.list(ctx, policyId);
  const sourceIds = new Set(sources.map((item) => item.id));
  if (batches.some((batch) => !sourceIds.has(batch.sourceContractDocumentId))) throw missing();
  const proposals = batches.flatMap((batch) =>
    batch.proposals.map((proposal) => ({
      ...proposal,
      policyId,
      ownerUserId: ctx.userId,
      sourceContractDocumentId: batch.sourceContractDocumentId,
      evidenceStatus: 'needs_review',
      sourceType: 'policy_reader',
      analysisRunId: runId,
      recordedByUserId: ctx.userId,
    })),
  );
  const write = async (transaction) => {
    if (!proposals.length) return [];
    await PolicyContractClause.bulkCreate(proposals, { transaction, ignoreDuplicates: true });
    const rows = await PolicyContractClause.findAll({
      where: {
        policyId,
        ownerUserId: ctx.userId,
        [Op.or]: proposals.map(({ sourceContractDocumentId, clauseKey, sourcePage, sourceQuote }) => ({
          sourceContractDocumentId,
          clauseKey,
          sourcePage,
          sourceQuote,
        })),
      },
      order: [
        ['sourcePage', 'ASC'],
        ['clauseKey', 'ASC'],
      ],
      transaction,
    });
    return rows.map((row) => row.toJSON());
  };
  return inTransaction(write, onWrite);
}

async function confirmPolicyReaderCandidate(ctx, policyId, contractClauseId) {
  const available = await contractDocuments.list(ctx, policyId);
  const row = await PolicyContractClause.findOne({
    where: { id: contractClauseId, policyId, ownerUserId: ctx.userId, evidenceStatus: 'needs_review' },
  });
  if (!row || row.sourceType !== 'policy_reader' || !available.some((item) => item.id === row.sourceContractDocumentId))
    throw missing();
  const source = available.find((item) => item.id === row.sourceContractDocumentId);
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  const page = extracted.pages.find((item) => item.pageNumber === row.sourcePage);
  if (!page?.text || !normalize(page.text).includes(normalize(row.sourceQuote)))
    throw new AppError(409, 'QUOTE_NOT_VERIFIED', 'La cita ya no coincide con la página del documento');
  return sequelize.transaction(async (transaction) => {
    const locked = await PolicyContractClause.findOne({
      where: { id: row.id, policyId, ownerUserId: ctx.userId, evidenceStatus: 'needs_review' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!locked || locked.sourceType !== 'policy_reader') throw missing();
    await locked.update({ evidenceStatus: 'literal_verified' }, { transaction });
    await agentMemory.invalidateForPolicy(ctx, policyId, transaction);
    return locked.toJSON();
  });
}

async function list(ctx, policyId) {
  await contractDocuments.list(ctx, policyId);
  const rows = await PolicyContractClause.findAll({
    where: { policyId, ownerUserId: ctx.userId },
    order: [
      ['clauseKey', 'ASC'],
      ['createdAt', 'ASC'],
    ],
  });
  return rows.map((row) => row.toJSON());
}

function resolveClauses(clauses, sources, asOf) {
  const applicable = new Map(sources.applicable.map((item) => [item.id, item]));
  const candidates = clauses.filter(
    (item) =>
      item.evidenceStatus === 'literal_verified' &&
      applicable.has(item.sourceContractDocumentId) &&
      (!item.effectiveFrom || item.effectiveFrom <= asOf) &&
      (!item.effectiveTo || item.effectiveTo >= asOf),
  );
  const overriddenIds = new Set();
  for (const amendment of candidates) {
    const source = applicable.get(amendment.sourceContractDocumentId);
    if (!source?.modifiesDocumentId || !source.affectedClauseIds?.length) continue;
    for (const original of candidates) {
      if (
        original.sourceContractDocumentId === source.modifiesDocumentId &&
        source.affectedClauseIds.includes(original.id)
      )
        overriddenIds.add(original.id);
    }
  }
  const byKey = new Map();
  for (const item of candidates) {
    if (!byKey.has(item.clauseKey)) byKey.set(item.clauseKey, []);
    byKey.get(item.clauseKey).push(item);
  }
  return [...byKey].map(([clauseKey, records]) => {
    const overridden = records.filter((item) => overriddenIds.has(item.id));
    const effective = records.filter((item) => !overriddenIds.has(item.id));
    const distinct = new Set(effective.map((item) => normalize(item.sourceQuote)));
    return {
      clauseKey,
      status:
        sources.status === 'conflict' || distinct.size > 1
          ? 'conflict'
          : sources.status !== 'resolved_sources'
            ? 'insufficient_evidence'
            : effective.length
              ? 'documented'
              : 'superseded',
      effective,
      overridden,
    };
  });
}

async function resolveForDate(ctx, policyId, asOf) {
  const sources = await resolution.resolve(ctx, policyId, asOf);
  return { sources, clauses: resolveClauses(await list(ctx, policyId), sources, asOf) };
}

module.exports = {
  add,
  confirmPolicyReaderCandidate,
  list,
  recordPolicyReaderProposals,
  recordPolicyReaderProposalBatch,
  resolveClauses,
  resolveForDate,
};
