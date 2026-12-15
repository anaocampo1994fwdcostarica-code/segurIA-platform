// CostAdvisor: el cálculo es determinista (cost-calculation.service) y los parámetros salen de las
// cláusulas vigentes de la póliza. Sin parámetros no hay nada que calcular ni que explicar: se
// devuelve la solicitud de datos sin llamar al modelo.
const policies = require('../../../insurance-policies/policy.service');
const advisor = require('../../advisor.service');
const sources = require('../../agents/sources');
const { fingerprintIds, normalizeText, scenarioKey } = require('../input-hash');
const { recordDegraded, recordNoCall } = require('./common');

const TYPES = ['deductible', 'copay', 'limit', 'coverage'];
const money = (value) => (value === null || value === undefined ? null : Number(value).toFixed(2));

/** Parámetros de la póliza en la moneda del escenario, o null si la póliza no los fija. */
function parametersFor(clauses, currency) {
  const amountOf = (type) =>
    clauses.find((c) => c.clauseType === type && c.amount !== null && c.currency === currency)?.amount ?? null;
  const percentCopay = clauses.find(
    (c) =>
      c.clauseType === 'copay' &&
      c.amount !== null &&
      (c.currency === null || c.currency === undefined) &&
      /\d(?:[.,]\d+)?\s*%/.test(c.quote ?? ''),
  );
  const percent = percentCopay?.amount ?? null;
  // El método no modela el coaseguro (porcentaje, tope, combinación con copago): se pide el dato.
  const coinsurance = clauses.some((c) => c.clauseType === 'copay' && /coaseguro/i.test(c.quote ?? ''));
  return {
    deductible: money(amountOf('deductible')),
    copayPercent: coinsurance || percent === null ? null : Number(percent),
    copayFixed: coinsurance ? null : percent === null ? money(amountOf('copay')) : '0.00',
    limit: money(amountOf('limit')),
  };
}

module.exports = {
  parametersFor,
  agent: 'cost_advisor',
  kind: 'cost',
  subjectType: 'policy',
  // El resultado vigente es uno por escenario.
  resultKeyOf: (subjectKey) => subjectKey,
  // El importe y el escenario no se guardan en la fila: solo en línea.
  payloadFromJob: () => null,

  async plan(ctx, { policyId, versionId, estimate }) {
    const version = await policies.getOwnVersion(ctx, policyId, versionId);
    const key = scenarioKey(estimate);
    const subject = {
      type: 'policy',
      id: version.policyId,
      key,
      resultKey: key,
      policyId,
      versionId: version.versionId,
    };
    const clauses = await sources.confirmedClauses(ctx, version, TYPES);
    const material = {
      amount: String(estimate.amount),
      currency: estimate.currency,
      scenario: normalizeText(estimate.scenario),
      clauses: fingerprintIds(clauses.map((c) => c.id)),
    };
    if (clauses.length === 0) return { subject, material, skip: 'NO_SOURCES' };
    const parameters = parametersFor(clauses, estimate.currency);
    const missing = Object.entries({
      deductible: parameters.deductible,
      copay: parameters.copayPercent ?? parameters.copayFixed,
      limit: parameters.limit,
    })
      .filter(([, value]) => value === null)
      .map(([name]) => name);
    return {
      subject,
      material,
      context: { parameters, missing },
      skip: null,
      noCall: missing.length > 0,
    };
  },

  async execute(ctx, { policyId, estimate }, plan) {
    const { parameters, missing } = plan.context;
    const base = { agent: 'cost_advisor', policyId, policyVersionId: plan.subject.versionId };
    const scenario = { currency: estimate.currency, amount: money(estimate.amount) };
    if (plan.noCall) {
      const row = await recordNoCall(ctx, {
        ...base,
        status: 'insufficient_info',
        result: { calculation: null, scenario, explanation: null, missingParameters: missing },
      });
      return { interactionId: row.id, runId: null, status: 'insufficient_info', mode: 'none' };
    }
    const reply = await advisor.explainCost(ctx, {
      policyId,
      versionId: plan.subject.versionId,
      currency: estimate.currency,
      amount: money(estimate.amount),
      deductible: parameters.deductible ?? '0.00',
      copayPercent: parameters.copayPercent ?? 0,
      copayFixed: parameters.copayFixed ?? '0.00',
      limit: parameters.limit,
      clauseIds: [],
    });
    if (reply.status !== 'provider_error')
      return { interactionId: reply.interactionId, runId: reply.runId, status: reply.status, mode: reply.mode };
    const row = await recordDegraded(ctx, {
      ...base,
      errorCode: reply.errorCode,
      result: { calculation: reply.calculation, scenario, explanation: null },
    });
    return { interactionId: row.id, runId: null, status: 'provider_error', mode: 'none', errorCode: reply.errorCode };
  },
};
