const { Op, fn, col } = require('sequelize');
const { sequelize, PersonalExpense } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const policies = require('../insurance-policies/policy.service');
const claims = require('../claims-tracking/claims.service');

function toMinor(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
function fromMinor(value) {
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}
function dateRange(from, to, field) {
  if (!from && !to) return {};
  return { [field]: { ...(from && { [Op.gte]: from }), ...(to && { [Op.lte]: to }) } };
}
async function listExpenses(ctx, filter = {}) {
  const where = {
    ...ownerScope(ctx),
    ...(filter.currency && { currency: filter.currency }),
    ...(filter.expenseType && { expenseType: filter.expenseType }),
    ...(filter.policyId && { policyId: filter.policyId }),
    ...dateRange(filter.from, filter.to, 'incurredOn'),
  };
  const rows = await PersonalExpense.findAll({
    where,
    order: [
      ['incurredOn', 'DESC'],
      ['createdAt', 'DESC'],
    ],
    limit: 200,
  });
  return rows.map((row) => ({
    id: row.id,
    policyId: row.policyId,
    claimTrackingId: row.claimTrackingId,
    expenseType: row.expenseType,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    incurredOn: row.incurredOn,
    createdAt: row.createdAt,
  }));
}
async function createExpense(ctx, input) {
  if (input.claimTrackingId && !input.policyId)
    throw new AppError(400, 'POLICY_REQUIRED', 'Asocie el gasto a una póliza');
  if (input.policyId) {
    const policy = await policies.getOwnPolicyReference(ctx, input.policyId);
    if (policy.currency && policy.currency !== input.currency)
      throw new AppError(400, 'CURRENCY_MISMATCH', 'La moneda debe coincidir con la póliza');
  }
  if (input.claimTrackingId) {
    const claim = await claims.get(ctx, input.claimTrackingId);
    if (claim.policyId !== input.policyId || claim.currency !== input.currency)
      throw new AppError(
        400,
        'CLAIM_EXPENSE_MISMATCH',
        'El gasto debe corresponder a la póliza y moneda del seguimiento',
      );
  }
  const row = await PersonalExpense.create({ ...ownerScope(ctx), ...input });
  return (await listExpenses(ctx, { policyId: row.policyId })).find((item) => item.id === row.id);
}
async function summary(ctx, filter = {}) {
  const expenseWhere = {
    ...ownerScope(ctx),
    ...(filter.currency && { currency: filter.currency }),
    ...(filter.expenseType && { expenseType: filter.expenseType }),
    ...(filter.policyId && { policyId: filter.policyId }),
    ...dateRange(filter.from, filter.to, 'incurredOn'),
  };
  const [expenseGroups, receipts, expenseMonths, receiptMonths, claimSpend, claimSpendMonthly, balances] =
    await Promise.all([
      PersonalExpense.findAll({
        where: expenseWhere,
        attributes: ['currency', 'expenseType', [fn('SUM', col('amount')), 'total']],
        group: ['currency', 'expenseType'],
        raw: true,
      }),
      filter.expenseType ? [] : claims.aggregateReceipts(ctx, filter),
      sequelize.query(
        `SELECT currency, to_char(date_trunc('month', incurred_on), 'YYYY-MM') AS month,
      expense_type AS category, SUM(amount)::text AS total FROM personal_expenses
      WHERE user_id = :userId AND (:fromDate IS NULL OR incurred_on >= CAST(:fromDate AS date))
      AND (:toDate IS NULL OR incurred_on <= CAST(:toDate AS date))
      AND (:currency IS NULL OR currency = :currency) AND (:expenseType IS NULL OR expense_type = :expenseType)
      AND (:policyId IS NULL OR policy_id = CAST(:policyId AS uuid))
      GROUP BY currency, month, category ORDER BY month, currency`,
        {
          replacements: {
            userId: ctx.userId,
            fromDate: filter.from ?? null,
            toDate: filter.to ?? null,
            currency: filter.currency ?? null,
            expenseType: filter.expenseType ?? null,
            policyId: filter.policyId ?? null,
          },
          type: require('sequelize').QueryTypes.SELECT,
        },
      ),
      filter.expenseType ? [] : claims.aggregateReceipts(ctx, { ...filter, monthly: true }),
      filter.expenseType ? [] : claims.aggregateClaimSpend(ctx, filter),
      filter.expenseType ? [] : claims.aggregateClaimSpend(ctx, { ...filter, monthly: true }),
      filter.expenseType ? [] : claims.aggregateBalances(ctx, filter),
    ]);
  const totals = new Map();
  const bucket = (currency) => {
    if (!totals.has(currency))
      totals.set(currency, {
        currency,
        expenses: '0.00',
        premiums: '0.00',
        deductible: '0.00',
        copay: '0.00',
        outOfPocket: '0.00',
        other: '0.00',
        reimbursementsReceived: '0.00',
        totalOutflow: '0.00',
      });
    return totals.get(currency);
  };
  for (const row of expenseGroups) {
    const result = bucket(row.currency);
    const amount = toMinor(row.total);
    result[
      row.expenseType === 'out_of_pocket' ? 'outOfPocket' : row.expenseType === 'premium' ? 'premiums' : row.expenseType
    ] = fromMinor(amount);
    result.expenses = fromMinor(toMinor(result.expenses) + amount);
  }
  for (const row of receipts) bucket(row.currency).reimbursementsReceived = fromMinor(toMinor(row.total));
  for (const result of totals.values()) result.totalOutflow = result.expenses;
  const monthly = new Map();
  for (const row of expenseMonths) {
    const key = `${row.month}:${row.currency}`;
    if (!monthly.has(key))
      monthly.set(key, {
        month: row.month,
        currency: row.currency,
        expenses: '0.00',
        reimbursementsReceived: '0.00',
        categories: {},
      });
    const month = monthly.get(key);
    const amount = toMinor(row.total);
    month.categories[row.category] = fromMinor(
      (month.categories[row.category] ? toMinor(month.categories[row.category]) : 0n) + amount,
    );
    month.expenses = fromMinor(toMinor(month.expenses) + amount);
  }
  for (const row of receiptMonths) {
    const key = `${row.month}:${row.currency}`;
    if (!monthly.has(key))
      monthly.set(key, {
        month: row.month,
        currency: row.currency,
        expenses: '0.00',
        reimbursementsReceived: '0.00',
        categories: {},
      });
    const month = monthly.get(key);
    month.reimbursementsReceived = fromMinor(toMinor(month.reimbursementsReceived) + toMinor(row.total));
  }
  return {
    from: filter.from ?? null,
    to: filter.to ?? null,
    policyId: filter.policyId ?? null,
    // Gasto médico de «Mis reembolsos» por moneda (mismos registros, sin copiarlos a gastos personales).
    claimSpend,
    claimSpendMonthly,
    balances,
    currencies: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    monthly: [...monthly.values()].sort(
      (a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency),
    ),
    methodology:
      'Montos por moneda, sin conversión. Reembolsos recibidos provienen de claim_receipts; no se duplican como gastos. El gasto médico de los reembolsos se agrupa por fecha de atención y lo recuperado, por fecha de pago.',
  };
}

// Gasto médico que la persona anota en «Mis finanzas» y que el inicio suma al de «Mis reembolsos»:
// deducibles, copagos y gasto directo sin trámite asociado (los ligados a un trámite ya están en su monto).
const DASHBOARD_MEDICAL_TYPES = ['deductible', 'copay', 'out_of_pocket'];
async function dashboardMedicalExpenses(ctx) {
  ownerScope(ctx);
  const rows = await sequelize.query(
    `SELECT currency, to_char(date_trunc('month', incurred_on), 'YYYY-MM') AS month, SUM(amount)::text AS total
       FROM personal_expenses
      WHERE user_id = :userId AND claim_tracking_id IS NULL AND expense_type IN (:types)
      GROUP BY currency, month ORDER BY month, currency`,
    {
      replacements: { userId: ctx.userId, types: DASHBOARD_MEDICAL_TYPES },
      type: require('sequelize').QueryTypes.SELECT,
    },
  );
  return rows.map((row) => ({ month: row.month, currency: row.currency, total: fromMinor(toMinor(row.total)) }));
}

async function exportOwn(ctx) {
  const rows = await PersonalExpense.findAll({
    where: ownerScope(ctx),
    order: [
      ['incurredOn', 'ASC'],
      ['createdAt', 'ASC'],
    ],
  });
  return rows.map((row) => ({
    id: row.id,
    policyId: row.policyId,
    claimTrackingId: row.claimTrackingId,
    expenseType: row.expenseType,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    incurredOn: row.incurredOn,
    createdAt: row.createdAt,
  }));
}

module.exports = { createExpense, dashboardMedicalExpenses, exportOwn, fromMinor, listExpenses, summary, toMinor };

/** RF-17: borra los movimientos financieros del titular. */
async function eraseOwn(userId, transaction) {
  for (const sql of ['DELETE FROM personal_expenses WHERE user_id = :userId']) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
