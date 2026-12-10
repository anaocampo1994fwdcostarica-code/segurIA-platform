// FinancialInsights: los indicadores los calcula el código; el modelo solo los explica. Sin
// movimientos no hay nada que explicar: no se llama al modelo.
const financeService = require('../../../insurance-finance/finance.service');
const advisor = require('../../advisor.service');
const { canonicalKey } = require('../input-hash');
const { recordDegraded } = require('./common');

module.exports = {
  agent: 'financial_insights',
  kind: 'financial',
  subjectType: 'finance_scope',
  // La entrada no se puede reconstruir desde la fila (los filtros no se guardan): solo en línea.
  payloadFromJob: () => null,

  async plan(ctx, { filters = {} }) {
    const metrics = await financeService.summary(ctx, filters);
    const subject = { type: 'finance_scope', id: null, key: canonicalKey(filters), policyId: null, versionId: null };
    const material = { filters: canonicalKey(filters), currencies: metrics.currencies, monthly: metrics.monthly };
    const empty = metrics.currencies.length === 0 && metrics.monthly.length === 0;
    return { subject, material, context: { metrics }, skip: empty ? 'NO_DATA' : null, noCall: false };
  },

  async execute(ctx, { filters = {} }, plan) {
    const reply = await advisor.financialInsights(ctx, filters);
    if (reply.status !== 'provider_error')
      return { interactionId: reply.interactionId, runId: reply.runId, status: reply.status, mode: reply.mode };
    const row = await recordDegraded(ctx, {
      agent: 'financial_insights',
      errorCode: reply.errorCode,
      result: { summary: '', observations: [], metrics: plan.context.metrics, filters },
    });
    return { interactionId: row.id, runId: null, status: 'provider_error', mode: 'none', errorCode: reply.errorCode };
  },
};
