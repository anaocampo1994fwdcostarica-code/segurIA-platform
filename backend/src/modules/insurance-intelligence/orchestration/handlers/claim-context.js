// Datos del trámite que comparten DocumentCheck y ClaimAssistant. Solo lectura, con propiedad
// verificada por los servicios de dominio.
const claims = require('../../../claims-tracking/claims.service');
const policies = require('../../../insurance-policies/policy.service');
const { dateKey } = require('./common');

async function loadClaim(ctx, claimId) {
  const claim = await claims.get(ctx, claimId);
  const reference = await policies.getOwnPolicyReference(ctx, claim.policyId);
  return { claim, reference, versionId: reference.activeVersionId };
}

/**
 * Qué documentos respaldan qué requisitos. Un requisito cuenta como entregado cuando el titular lo
 * marcó cumplido y hay documentos asociados al trámite; se reparten por orden. Es una suposición
 * deliberadamente conservadora: sin documentos asociados el requisito queda como faltante.
 */
function claimItems(claim) {
  const docs = claim.documents ?? [];
  if (docs.length === 0) return [];
  return (claim.requirements ?? [])
    .filter((item) => item.fulfilled && item.sourceClauseId)
    .map((item, index) => ({ requirementClauseId: item.sourceClauseId, documentId: docs[index % docs.length].id }));
}

const lastStep = (claim) => {
  const step = claim.history?.at(-1);
  return step ? { to: step.toStatus, at: dateKey(step.occurredAt) } : null;
};

const requirementsMaterial = (claim) =>
  (claim.requirements ?? []).map((item) => [item.id, Boolean(item.fulfilled)]).sort();

const documentsMaterial = (claim) =>
  (claim.documents ?? []).map((doc) => [doc.id, doc.category, dateKey(doc.createdAt)]).sort();

module.exports = { claimItems, documentsMaterial, lastStep, loadClaim, requirementsMaterial };
