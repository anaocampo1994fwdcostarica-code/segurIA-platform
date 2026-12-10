const { UniqueConstraintError } = require('sequelize');
const { PolicyBenefit, sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const contractDocuments = require('./contract-document.service');
const resolution = require('./contract-resolution.service');
const documents = require('../document-management/document.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const norm = (value) => String(value).replace(/\s+/g, ' ').trim();
const contractTypes = new Set([
  'particular_conditions',
  'individual_certificate',
  'contracted_benefits',
  'policy_schedule',
  'addendum',
  'endorsement',
  'renewal',
]);

function numericInQuote(amount, quote) {
  if (amount === null || amount === undefined) return true;
  const expected = Number(amount);
  return [...quote.matchAll(/\d[\d.,]*/g)].some(([token]) => {
    const text = token.trim();
    const decimal = /[.,]\d{1,2}$/.test(text);
    const value = decimal
      ? Number(text.slice(0, -3).replace(/[.,]/g, '') + '.' + text.slice(-2))
      : Number(text.replace(/[.,]/g, ''));
    return Number.isFinite(value) && value === expected;
  });
}

async function add(ctx, policyId, input) {
  const sources = await contractDocuments.list(ctx, policyId);
  const source = sources.find((item) => item.id === input.sourceContractDocumentId);
  if (!source) throw missing();
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  const page = extracted.pages.find((item) => item.pageNumber === input.sourcePage);
  if (!page?.text || !norm(page.text).includes(norm(input.sourceQuote)))
    throw new AppError(400, 'QUOTE_NOT_VERIFIED', 'La cita no coincide literalmente con la página');
  for (const key of ['limitAmount', 'sublimitAmount', 'deductibleAmount', 'copayAmount', 'coinsurancePercent'])
    if (!numericInQuote(input[key], input.sourceQuote))
      throw new AppError(400, 'AMOUNT_NOT_VERIFIED', 'Una cifra no consta en la cita literal');
  if (input.selectionState === 'contracted' && !contractTypes.has(source.documentType))
    throw new AppError(400, 'CONTRACT_SOURCE_REQUIRED', 'Una oferta general no acredita contratación');
  let row;
  try {
    row = await sequelize.transaction(async (transaction) => {
      const benefit = await PolicyBenefit.create(
        {
          ...input,
          plan: input.plan ?? '',
          policyId,
          ownerUserId: ctx.userId,
          recordedByUserId: ctx.userId,
          evidenceStatus: 'literal_verified',
        },
        { transaction },
      );
      await agentMemory.invalidateForPolicy(ctx, policyId, transaction);
      return benefit;
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'BENEFIT_ALREADY_RECORDED', 'Este plan ya está registrado desde esa fuente');
    throw error;
  }
  return row.toJSON();
}

async function list(ctx, policyId) {
  await contractDocuments.list(ctx, policyId);
  const rows = await PolicyBenefit.findAll({
    where: { policyId, ownerUserId: ctx.userId },
    order: [
      ['benefitKey', 'ASC'],
      ['createdAt', 'ASC'],
    ],
  });
  return rows.map((row) => row.toJSON());
}

function resolveBenefits(benefits, sources, asOf) {
  const applicable = new Set(sources.applicable.map((item) => item.id));
  const sourceById = new Map(sources.applicable.map((item) => [item.id, item]));
  const groups = new Map();
  for (const benefit of benefits) {
    if (!groups.has(benefit.benefitKey)) groups.set(benefit.benefitKey, []);
    groups.get(benefit.benefitKey).push(benefit);
  }
  return [...groups].map(([benefitKey, records]) => {
    const candidates = records.filter(
      (item) =>
        applicable.has(item.sourceContractDocumentId) &&
        (!item.effectiveFrom || item.effectiveFrom <= asOf) &&
        (!item.effectiveTo || item.effectiveTo >= asOf),
    );
    const contractedBeforeAmendments = candidates.filter(
      (item) =>
        item.selectionState === 'contracted' &&
        contractTypes.has(sourceById.get(item.sourceContractDocumentId)?.documentType),
    );
    // Un alcance de modificación explícito puede sustituir o cancelar el registro original.
    // La cancelación se representa con not_contracted; no debe requerir que exista un nuevo monto.
    const modifiers = candidates.filter((item) => {
      const source = sourceById.get(item.sourceContractDocumentId);
      return (
        ['contracted', 'not_contracted'].includes(item.selectionState) &&
        contractTypes.has(source?.documentType) &&
        source?.modifiesDocumentId &&
        source.affectedBenefitKeys?.includes(benefitKey)
      );
    });
    const replaced = new Set(
      modifiers.map((item) => sourceById.get(item.sourceContractDocumentId)?.modifiesDocumentId),
    );
    const contracted = contractedBeforeAmendments.filter((item) => !replaced.has(item.sourceContractDocumentId));
    const canceled = modifiers.some((item) => item.selectionState === 'not_contracted');
    const offered = candidates.filter((item) => item.selectionState === 'offered');
    const conflicts =
      contracted.length > 1 && new Set(contracted.map((item) => `${item.plan}:${item.limitAmount}`)).size > 1;
    return {
      benefitKey,
      status:
        sources.status === 'conflict' || conflicts
          ? 'conflict'
          : sources.status !== 'resolved_sources'
            ? 'contract_not_established'
            : canceled
              ? 'not_contracted_documented'
              : contracted.length === 1
                ? 'contracted_documented'
                : candidates.some((item) => item.selectionState === 'not_contracted')
                  ? 'not_contracted_documented'
                  : 'contract_not_established',
      contracted: contracted.length === 1 && !conflicts ? contracted[0] : null,
      offered,
      sourceIds: candidates.map((item) => item.sourceContractDocumentId),
    };
  });
}

async function resolveForDate(ctx, policyId, asOf) {
  const sources = await resolution.resolve(ctx, policyId, asOf);
  return { sources, benefits: resolveBenefits(await list(ctx, policyId), sources, asOf) };
}

module.exports = { add, list, resolveBenefits, resolveForDate };
