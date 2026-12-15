const { UniqueConstraintError, Op, fn, col } = require('sequelize');
const { PolicyBenefit, BenefitUsage, sequelize } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const contractDocuments = require('./contract-document.service');
const resolution = require('./contract-resolution.service');
const documents = require('../document-management/document.service');
const agentMemory = require('../insurance-intelligence/agent-memory.service');
const clauses = require('./contract-clause.service');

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
function coveragePercentInQuote(value, quote) {
  if (value === undefined || value === null) return true;
  const match = String(quote).match(/(?:cobertura|cubre|cubierto)[^.;\n]{0,80}?\b(\d{1,3}(?:[.,]\d{1,2})?)\s*%/i);
  return Boolean(match && Number(match[1].replace(',', '.')) === Number(value));
}

async function add(ctx, policyId, input) {
  const sources = await contractDocuments.list(ctx, policyId);
  const source = sources.find((item) => item.id === input.sourceContractDocumentId);
  if (!source) throw missing();
  const extracted = await documents.extractOwnDocumentPages(ctx, source.documentId);
  const page = extracted.pages.find((item) => item.pageNumber === input.sourcePage);
  if (!page?.text || !norm(page.text).includes(norm(input.sourceQuote)))
    throw new AppError(400, 'QUOTE_NOT_VERIFIED', 'La cita no coincide literalmente con la página');
  for (const key of [
    'limitAmount',
    'sublimitAmount',
    'deductibleAmount',
    'copayAmount',
    'coinsurancePercent',
    'coveragePercent',
  ])
    if (!numericInQuote(input[key], input.sourceQuote))
      throw new AppError(400, 'AMOUNT_NOT_VERIFIED', 'Una cifra no consta en la cita literal');
  if (!coveragePercentInQuote(input.coveragePercent, input.sourceQuote))
    throw new AppError(400, 'COVERAGE_NOT_VERIFIED', 'El porcentaje de cobertura no consta en la cita literal');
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
  const resolved = resolveBenefits(await list(ctx, policyId), sources, asOf);
  const clauseGroups = clauses.resolveClauses(await clauses.list(ctx, policyId), sources, asOf);
  const sourceDocuments = sources.applicable.length ? await contractDocuments.list(ctx, policyId) : [];
  const documentNames = new Map(sourceDocuments.map((item) => [item.id, item.document?.filename ?? null]));
  const contractedIds = resolved
    .filter((entry) => entry.status === 'contracted_documented')
    .map((entry) => entry.contracted.id);
  const usageTotals = contractedIds.length
    ? await BenefitUsage.findAll({
        attributes: [
          'benefitId',
          [fn('COUNT', col('id')), 'registeredCount'],
          [fn('SUM', col('quantity')), 'quantityUsed'],
        ],
        where: {
          benefitId: { [Op.in]: contractedIds },
          policyId,
          ownerUserId: ctx.userId,
          deletedAt: null,
          usedOn: { [Op.lte]: asOf },
        },
        group: ['benefitId'],
        raw: true,
      })
    : [];
  const totals = new Map(
    usageTotals.map((row) => [
      row.benefitId,
      { registeredCount: Number(row.registeredCount), quantityUsed: row.quantityUsed },
    ]),
  );
  const benefits = resolved.map((entry) => ({
    ...entry,
    tracking:
      entry.contracted && entry.status === 'contracted_documented' ? (totals.get(entry.contracted.id) ?? null) : null,
    conditions:
      entry.status === 'contracted_documented'
        ? clauseGroups
            .filter((group) => group.clauseKey === entry.benefitKey && group.status === 'documented')
            .flatMap((group) => group.effective)
            .filter((clause) =>
              [
                'requirement',
                'procedure',
                'exclusion',
                'exception',
                'waiting_period',
                'network_condition',
                'special_condition',
                'territorial_restriction',
              ].includes(clause.clauseType),
            )
            .map((clause) => ({
              ...clause,
              documentName: documentNames.get(clause.sourceContractDocumentId),
            }))
        : [],
    citation:
      entry.contracted && entry.status === 'contracted_documented'
        ? {
            documentName: documentNames.get(entry.contracted.sourceContractDocumentId) ?? null,
            page: entry.contracted.sourcePage,
            quote: entry.contracted.sourceQuote,
            effectiveFrom: entry.contracted.effectiveFrom,
            effectiveTo: entry.contracted.effectiveTo,
          }
        : null,
    guidance: [],
  }));
  const versionIds = [...new Set(sources.applicable.map((item) => item.legacyVersionId).filter(Boolean))];
  let guidance = [];
  if (sources.status === 'resolved_sources' && versionIds.length === 1) {
    const agents = require('../insurance-intelligence/agent-events.service');
    guidance = await agents.readPolicyGuidance(ctx, versionIds[0]);
  }
  const related = benefits.filter((item) => item.contracted && item.status === 'contracted_documented');
  for (const item of related) {
    const matchingClauses = item.conditions ?? [];
    item.guidance = guidance.flatMap((view) =>
      (view.data?.points ?? []).flatMap((point) => {
        const citations = (point.citations ?? []).filter((citation) =>
          matchingClauses.some(
            (clause) =>
              citation.pageNumber === clause.sourcePage && norm(citation.quote).includes(norm(clause.sourceQuote)),
          ),
        );
        return citations.length ? [{ kind: view.kind, statement: point.statement, citations }] : [];
      }),
    );
  }
  return { sources, benefits, guidance };
}

/** Usos que la persona registró por beneficio contratado (nunca un saldo oficial). */
async function usageSummary(ctx, policyId) {
  const rows = (await list(ctx, policyId)).filter((row) => row.selectionState === 'contracted');
  if (rows.length === 0) return [];
  const totals = await BenefitUsage.findAll({
    attributes: [
      'benefitId',
      [fn('COUNT', col('id')), 'registeredCount'],
      [fn('SUM', col('quantity')), 'quantityUsed'],
    ],
    where: { benefitId: { [Op.in]: rows.map((row) => row.id) }, policyId, ownerUserId: ctx.userId, deletedAt: null },
    group: ['benefitId'],
    raw: true,
  });
  const byId = new Map(totals.map((row) => [row.benefitId, row]));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    registeredCount: Number(byId.get(row.id)?.registeredCount ?? 0),
    quantityUsed: byId.get(row.id)?.quantityUsed ?? '0',
  }));
}

module.exports = { add, list, resolveBenefits, resolveForDate, usageSummary };
