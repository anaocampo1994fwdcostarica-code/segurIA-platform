const { UniqueConstraintError } = require('sequelize');
const { PolicyContractClause, sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const contractDocuments = require('./contract-document.service');
const resolution = require('./contract-resolution.service');
const documents = require('../document-management/document.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const normalize = (value) => String(value).replace(/\s+/g, ' ').trim();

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
      const clause = await PolicyContractClause.create({
        ...input, policyId, ownerUserId: ctx.userId, recordedByUserId: ctx.userId,
        evidenceStatus: 'literal_verified',
      }, { transaction });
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

async function list(ctx, policyId) {
  await contractDocuments.list(ctx, policyId);
  const rows = await PolicyContractClause.findAll({
    where: { policyId, ownerUserId: ctx.userId },
    order: [['clauseKey', 'ASC'], ['createdAt', 'ASC']],
  });
  return rows.map((row) => row.toJSON());
}

function resolveClauses(clauses, sources, asOf) {
  const applicable = new Map(sources.applicable.map((item) => [item.id, item]));
  const candidates = clauses.filter((item) => applicable.has(item.sourceContractDocumentId)
    && (!item.effectiveFrom || item.effectiveFrom <= asOf)
    && (!item.effectiveTo || item.effectiveTo >= asOf));
  const byKey = new Map();
  for (const item of candidates) {
    if (!byKey.has(item.clauseKey)) byKey.set(item.clauseKey, []);
    byKey.get(item.clauseKey).push(item);
  }
  return [...byKey].map(([clauseKey, records]) => {
    const overridden = new Set();
    for (const item of records) {
      const modifier = applicable.get(item.sourceContractDocumentId);
      if (!modifier?.modifiesDocumentId) continue;
      for (const original of records) {
        if (original.sourceContractDocumentId === modifier.modifiesDocumentId
          && modifier.affectedClauseIds.includes(original.id)) overridden.add(original.id);
      }
    }
    const effective = records.filter((item) => !overridden.has(item.id));
    const distinct = new Set(effective.map((item) => normalize(item.sourceQuote)));
    return { clauseKey,
      status: sources.status === 'conflict' || distinct.size > 1 ? 'conflict'
        : sources.status !== 'resolved_sources' ? 'insufficient_evidence'
          : effective.length ? 'documented' : 'insufficient_evidence',
      effective, overridden: records.filter((item) => overridden.has(item.id)),
    };
  });
}

async function resolveForDate(ctx, policyId, asOf) {
  const sources = await resolution.resolve(ctx, policyId, asOf);
  return { sources, clauses: resolveClauses(await list(ctx, policyId), sources, asOf) };
}

module.exports = { add, list, resolveClauses, resolveForDate };
