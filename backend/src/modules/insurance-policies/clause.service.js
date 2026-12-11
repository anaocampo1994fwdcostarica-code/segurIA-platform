// Cláusulas extraídas de pólizas propias. Cada operación revalida la propiedad de la versión.
// ADR 0033: una cláusula está vigente (confirmada y no sustituida), pendiente (resultado de un
// análisis en revisión) o sustituida (histórico conservado para las citas anteriores).
const { Op } = require('sequelize');
const { ExtractedClause, Policy, PolicyVersion } = require('../../database/models');
const policies = require('./policy.service');
const { CLAUSE_TYPES } = require('./extracted-clause.model');

const stateOf = (row) => (row.supersededAt ? 'superseded' : row.confirmedAt ? 'current' : 'pending');

const serialize = (row) => ({
  id: row.id,
  clauseType: row.clauseType,
  title: row.title,
  sectionRef: row.sectionRef,
  pageNumber: row.pageNumber,
  quote: row.extractedValue,
  amount: row.amount === null ? null : Number(row.amount),
  currency: row.currency,
  // Solo lo vigente cuenta como confirmado: una cláusula sustituida deja de serlo para consultas y agentes.
  confirmed: stateOf(row) === 'current',
  state: stateOf(row),
  supersededAt: row.supersededAt ?? null,
});

const SCOPES = {
  active: { supersededAt: null }, // vigentes y pendientes
  current: { supersededAt: null, confirmedAt: { [Op.ne]: null } },
  pending: { supersededAt: null, confirmedAt: null },
  all: {}, // incluye el histórico (exportación del titular)
};

/** scope: 'active' (predeterminado: vigentes y pendientes) | 'current' | 'pending' | 'all'. */
async function listForVersion(ctx, policyId, versionId, { scope = 'active', transaction } = {}) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  const rows = await ExtractedClause.findAll({
    where: { policyVersionId: versionId, ...SCOPES[scope] },
    order: [
      ['pageNumber', 'ASC'],
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  });
  return rows.map(serialize);
}

/** Qué hay en la versión: lo vigente y/o un resultado pendiente de confirmar. */
async function stateForVersion(ctx, policyId, versionId, transaction) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  const [current, pending] = await Promise.all(
    ['current', 'pending'].map((scope) =>
      ExtractedClause.count({ where: { policyVersionId: versionId, ...SCOPES[scope] }, transaction }),
    ),
  );
  return { hasCurrent: current > 0, hasPending: pending > 0 };
}

/**
 * Reemplaza el resultado PENDIENTE (reproceso idempotente). Nunca toca lo vigente ni el histórico:
 * las citas de respuestas anteriores siguen apuntando a su cláusula. Solo debe invocarse con el
 * resultado nuevo ya validado y dentro de la transacción.
 */
async function replacePending(ctx, policyId, versionId, clauses, transaction) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  // Un resultado pendiente nunca fue vigente, así que no puede estar citado ni usado por un trámite.
  await ExtractedClause.destroy({ where: { policyVersionId: versionId, ...SCOPES.pending }, transaction });
  const rows = [];
  // El listado ordena por página y fecha: un milisegundo por cláusula conserva el orden del documento.
  const start = Date.now();
  for (const [index, clause] of clauses.entries()) {
    rows.push(
      await ExtractedClause.create(
        {
          createdAt: new Date(start + index),
          policyVersionId: versionId,
          clauseType: clause.clauseType,
          title: clause.title,
          sectionRef: clause.sectionRef,
          pageNumber: clause.pageNumber,
          extractedValue: clause.quote,
          amount: clause.amount,
          currency: clause.currency,
        },
        { transaction },
      ),
    );
  }
  return rows.map(serialize);
}

/**
 * Intercambio atómico (dentro de la transacción del llamador): confirma lo pendiente y sustituye lo
 * vigente anterior, si lo había. Devuelve `confirmed` (filas confirmadas) y `replaced` (filas sustituidas).
 */
async function confirmForVersion(ctx, policyId, versionId, transaction) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  const now = new Date();
  const pending = await ExtractedClause.count({
    where: { policyVersionId: versionId, ...SCOPES.pending },
    transaction,
  });
  if (pending === 0) return { confirmed: 0, replaced: 0 };
  const [replaced] = await ExtractedClause.update(
    { supersededAt: now },
    { where: { policyVersionId: versionId, ...SCOPES.current }, transaction },
  );
  await ExtractedClause.update(
    { confirmedAt: now },
    { where: { policyVersionId: versionId, ...SCOPES.pending }, transaction },
  );
  return { confirmed: pending, replaced };
}

/**
 * Resuelve citas históricas: para cada cláusula citada que pertenezca a una póliza del propio titular
 * devuelve su estado (vigente, pendiente o sustituida), página y versión. Lo ajeno o inexistente no
 * aparece (sin referencias cruzadas entre propietarios).
 */
async function describeOwn(ctx, clauseIds) {
  const ids = [...new Set(clauseIds.filter(Boolean))];
  if (ids.length === 0 || ctx.role !== 'insured') return new Map();
  const rows = await ExtractedClause.findAll({ where: { id: ids } });
  const versions = rows.length
    ? await PolicyVersion.findAll({ where: { id: rows.map((r) => r.policyVersionId) } })
    : [];
  const owned = versions.length
    ? await Policy.findAll({
        where: { id: versions.map((v) => v.policyId), ownerUserId: ctx.userId },
        attributes: ['id'],
      })
    : [];
  const ownPolicies = new Set(owned.map((p) => p.id));
  const ownVersions = new Map(versions.filter((v) => ownPolicies.has(v.policyId)).map((v) => [v.id, v]));
  return new Map(
    rows
      .filter((row) => ownVersions.has(row.policyVersionId))
      .map((row) => [
        row.id,
        {
          state: stateOf(row),
          clauseType: row.clauseType,
          pageNumber: row.pageNumber,
          sectionRef: row.sectionRef,
          policyId: ownVersions.get(row.policyVersionId).policyId,
          policyVersionId: row.policyVersionId,
          supersededAt: row.supersededAt ?? null,
        },
      ]),
  );
}

module.exports = {
  CLAUSE_TYPES,
  confirmForVersion,
  describeOwn,
  listForVersion,
  replacePending,
  stateForVersion,
};
