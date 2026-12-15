// «Estimar costos»: parámetros leídos del PDF vigente + cálculo determinista + historial propio.
// Sin modelo de IA: no requiere consentimiento de IA, no consume cuota y no encola nada. Lo que la
// persona ingresa (tarifa, deducible pendiente) es una simulación explícita: nunca se guarda como cláusula.
const { Op } = require('sequelize');
const { AiInteraction } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { decryptJson } = require('../../shared/crypto/field-crypto');
const policies = require('../insurance-policies/policy.service');
const reader = require('./policy-reader.service');
const interactions = require('./interaction.service');
const { resolveCost } = require('./cost-resolution');

const ENGINE = 'cost-engine.v1';

async function resolveVersion(ctx, policyId, versionId) {
  if (versionId) return (await policies.getOwnVersion(ctx, policyId, versionId)).versionId;
  const reference = await policies.getOwnPolicyReference(ctx, policyId);
  if (!reference.activeVersionId)
    throw new AppError(409, 'POLICY_VERSION_UNAVAILABLE', 'La póliza no tiene una versión vigente para consultar');
  return reference.activeVersionId;
}

async function load(ctx, policyId, versionId) {
  ownerScope(ctx);
  const resolved = await resolveVersion(ctx, policyId, versionId);
  const data = await reader.loadPolicyFacts(ctx, policyId, resolved);
  return { versionId: resolved, data, params: data.facts.costs };
}

/** Datos para armar el formulario: aseguradora, servicios de la póliza y si el documento es legible. */
async function setup(ctx, policyId, versionId) {
  const { versionId: resolved, data, params } = await load(ctx, policyId, versionId);
  const analysis = await reader.getAnalysis(ctx, policyId, resolved);
  return {
    policyId,
    versionId: resolved,
    readable: data.facts.readable,
    demo: params.demo,
    currency: params.currency,
    documentData: params.documentData,
    validity: params.validity,
    analysis: { status: analysis.status, confirmed: analysis.confirmed },
    services: params.services.map((item) => ({
      confirmation: data.isConfirmed(item.page, item.quote) ? 'confirmed' : 'pending',
      key: item.key,
      name: item.name,
      page: item.page,
      optional: item.optional,
      limit: item.limit && { kind: item.limit.kind, text: item.limit.text },
    })),
    networks: params.hasNetworks,
  };
}

const slim = (condition) => ({
  key: condition.key,
  label: condition.label,
  status: condition.status,
  value: condition.value,
  text: condition.text,
  page: condition.page,
  quote: condition.quote,
  userEntered: condition.userEntered,
  contractual: condition.contractual ?? null,
});

function publicResult(resolution) {
  return {
    ready: resolution.ready,
    partial: resolution.partial,
    conditions: resolution.conditions.map(slim),
    missing: resolution.missing,
    warnings: resolution.warnings,
    calculation: resolution.calculation,
    serviceName: resolution.serviceName,
    currency: resolution.currency,
  };
}

async function conditions(ctx, policyId, input) {
  const { data, params } = await load(ctx, policyId, input.versionId);
  const resolution = resolveCost(params, { ...input, amount: undefined });
  if (resolution.error) throw new AppError(400, 'VALIDATION_ERROR', 'El servicio no consta en la póliza');
  return data.annotate(publicResult(resolution));
}

async function calculateAndRecord(ctx, policyId, input) {
  const { versionId, data, params } = await load(ctx, policyId, input.versionId);
  const resolution = resolveCost(params, input);
  if (resolution.error) throw new AppError(400, 'VALIDATION_ERROR', 'El servicio no consta en la póliza');
  const result = data.annotate(publicResult(resolution));
  const complete = Boolean(result.calculation);
  const row = await interactions.record(ctx, {
    agent: 'cost_advisor',
    policyId,
    policyVersionId: versionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    status: complete ? 'answered' : 'insufficient_info',
    result: {
      engine: ENGINE,
      request: {
        serviceKey: input.serviceKey,
        serviceName: resolution.serviceName,
        serviceDate: input.serviceDate,
        modality: input.modality,
        amount: input.amount,
        // Simulación explícita de la persona: queda aparte de las cláusulas del contrato.
        userEntered: {
          recognizedTariff: input.recognizedTariff ?? null,
          deductiblePending: input.deductiblePending ?? null,
          assumeBilledAsRecognized: Boolean(input.assumeBilledAsRecognized),
        },
      },
      ...result,
    },
  });
  return { id: row.id, createdAt: row.createdAt, status: complete ? 'calculated' : 'incomplete', ...result };
}

/** Historial: lo calculado, separado de los intentos incompletos. Incluye registros del flujo anterior. */
async function history(ctx, policyId) {
  ownerScope(ctx);
  await policies.getOwnPolicyReference(ctx, policyId); // ajeno -> 404
  const rows = await AiInteraction.findAll({
    where: { ...ownerScope(ctx), agent: 'cost_advisor', policyId, resultEncrypted: { [Op.ne]: null } },
    order: [['createdAt', 'DESC']],
    limit: 40,
  });
  const calculated = [];
  const incomplete = [];
  for (const row of rows) {
    const data = decryptJson(row.resultEncrypted) ?? {};
    // Una explicación no es un cálculo ni un intento incompleto.
    if (data.explanationOf) continue;
    const base = { id: row.id, createdAt: row.createdAt };
    if (data.engine === ENGINE && data.calculation) {
      const { calculation: c } = data;
      calculated.push({
        ...base,
        serviceName: data.request?.serviceName ?? null,
        serviceDate: data.request?.serviceDate ?? null,
        modality: c.modality,
        currency: c.currency,
        amount: c.amount,
        insurerPays: c.insurerPays,
        patientPays: c.patientPays,
      });
    } else if (data.calculation) {
      // Flujo anterior: monto, parte de la aseguradora y gasto personal, sin servicio ni fecha.
      calculated.push({
        ...base,
        serviceName: null,
        serviceDate: null,
        modality: null,
        currency: data.calculation.currency,
        amount: data.calculation.amount,
        insurerPays: data.calculation.estimatedInsurer,
        patientPays: data.calculation.estimatedOutOfPocket,
      });
    } else {
      incomplete.push({
        ...base,
        serviceName: data.request?.serviceName ?? null,
        missing: (data.missing ?? []).map((item) => item.title),
      });
    }
  }
  return { calculated: calculated.slice(0, 10), incomplete: incomplete.slice(0, 10) };
}

module.exports = {
  resolveVersion,
  calculateAndRecord,
  conditions,
  history,
  setup,
};
