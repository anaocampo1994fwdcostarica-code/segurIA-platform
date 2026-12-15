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

/** Solo vínculos explícitos y activos; los adjuntos históricos quedan sin verificar. */
function claimItems(claim) {
  const requirements = new Map((claim.requirements ?? []).map((item) => [item.id, item]));
  const attached = new Set((claim.documents ?? []).map((item) => item.id));
  return (claim.requirementEvidence ?? [])
    .filter(
      (item) =>
        ['associated', 'pending_review', 'sufficient_orientative'].includes(item.reviewStatus) &&
        attached.has(item.documentId),
    )
    .map((item) => ({
      requirementClauseId: requirements.get(item.requirementId)?.sourceClauseId,
      documentId: item.documentId,
    }))
    .filter((item) => item.requirementClauseId);
}

const lastStep = (claim) => {
  const step = claim.history?.at(-1);
  return step ? { to: step.toStatus, at: dateKey(step.occurredAt) } : null;
};

const requirementsMaterial = (claim) =>
  (claim.requirements ?? []).map((item) => [item.id, Boolean(item.fulfilled)]).sort();

const documentsMaterial = (claim) => ({
  documents: (claim.documents ?? []).map((doc) => [doc.id, doc.category, dateKey(doc.createdAt)]).sort(),
  evidence: (claim.requirementEvidence ?? [])
    .map((item) => [item.requirementId, item.documentId, item.reviewStatus, dateKey(item.reviewedAt)])
    .sort(),
});

module.exports = { claimItems, documentsMaterial, lastStep, loadClaim, requirementsMaterial };
