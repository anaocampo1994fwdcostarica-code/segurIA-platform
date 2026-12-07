// Cláusulas extraídas de pólizas propias. Cada operación revalida la propiedad de la versión.
const { ExtractedClause } = require('../../database/models');
const policies = require('./policy.service');
const { CLAUSE_TYPES } = require('./extracted-clause.model');

const serialize = (row) => ({
  id: row.id,
  clauseType: row.clauseType,
  title: row.title,
  sectionRef: row.sectionRef,
  pageNumber: row.pageNumber,
  quote: row.extractedValue,
  amount: row.amount === null ? null : Number(row.amount),
  currency: row.currency,
  confirmed: Boolean(row.confirmedAt),
});

async function listForVersion(ctx, policyId, versionId) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  const rows = await ExtractedClause.findAll({
    where: { policyVersionId: versionId },
    order: [
      ['pageNumber', 'ASC'],
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  return rows.map(serialize);
}

/** Reemplaza el resultado no confirmado (reproceso idempotente). Devuelve las cláusulas creadas. */
async function replaceUnconfirmed(ctx, policyId, versionId, clauses, transaction) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  await ExtractedClause.destroy({ where: { policyVersionId: versionId, confirmedAt: null }, transaction });
  const rows = [];
  for (const clause of clauses) {
    rows.push(
      await ExtractedClause.create(
        {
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

async function confirmForVersion(ctx, policyId, versionId, transaction) {
  await policies.getOwnVersion(ctx, policyId, versionId);
  await ExtractedClause.update(
    { confirmedAt: new Date() },
    { where: { policyVersionId: versionId, confirmedAt: null }, transaction },
  );
}

module.exports = { CLAUSE_TYPES, confirmForVersion, listForVersion, replaceUnconfirmed };
