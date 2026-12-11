// Preanálisis de cobertura: lectura local del PDF vigente aplicada a una situación concreta.
// No usa modelo de IA, no guarda la consulta, no crea trámites y no requiere consentimiento de IA.
const { ownerScope } = require('../../shared/access/access-context');
const documents = require('../document-management/document.service');
const reader = require('./policy-reader.service');
const costs = require('./cost-estimate.service');
const { buildPreanalysis, listServices } = require('./preanalysis');
const { readCostParameters } = require('./cost-parameters');

async function load(ctx, policyId, versionId) {
  ownerScope(ctx);
  const resolved = await costs.resolveVersion(ctx, policyId, versionId);
  const { version, pages } = await reader.readPolicyPages(ctx, policyId, resolved);
  return { version, versionId: resolved, pages };
}

/** Datos del formulario: aseguradora, servicios de la póliza y estado del análisis (la versión queda en el servidor). */
async function setup(ctx, policyId, versionId) {
  const { version, versionId: resolved, pages } = await load(ctx, policyId, versionId);
  const analysis = await reader.getAnalysis(ctx, policyId, resolved);
  const { services, overview } = listServices(pages);
  return {
    policyId,
    versionId: resolved,
    readable: pages.some((page) => page.text.trim()),
    demo: readCostParameters(pages, version).demo,
    documentData: overview.documentData,
    analysis: { status: analysis.status, confirmed: analysis.confirmed },
    services,
  };
}

async function run(ctx, policyId, input) {
  const { version, versionId, pages } = await load(ctx, policyId, input.versionId);
  const own = (await documents.list(ctx)).filter((doc) => doc.classification === 'personal_private');
  const result = buildPreanalysis({
    pages,
    version,
    documents: own.map((doc) => ({ id: doc.id, filename: doc.filename })),
    situation: {
      serviceKey: input.serviceKey,
      serviceText: input.serviceText,
      stage: input.stage,
      serviceDate: input.serviceDate,
      text: input.situation,
    },
  });
  return { policyId, versionId, ...result };
}

module.exports = { run, setup };
