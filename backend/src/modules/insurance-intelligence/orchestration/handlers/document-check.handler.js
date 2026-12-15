// DocumentCheck: la lista de faltantes es de código (autoridad); el modelo solo explica. Si no falta
// nada, el resultado es determinista y NO se llama al modelo (ni consume cuota ni presupuesto).
const policies = require('../../../insurance-policies/policy.service');
const advisor = require('../../advisor.service');
const sources = require('../../agents/sources');
const { splitRequirements } = require('../../agents/requirements');
const { claimItems, documentsMaterial, loadClaim, requirementsMaterial } = require('./claim-context');
const { recordDegraded, recordNoCall } = require('./common');

const storedFrom = (lists, notes = []) => ({
  summary: { provided: lists.provided.length, missing: lists.missing.length },
  provided: lists.provided,
  missing: lists.missing,
  notes,
});

module.exports = {
  agent: 'document_check',
  kind: 'document_check',
  subjectType: 'claim',
  payloadFromJob: (job) => ({ claimId: job.subjectId }),

  async plan(ctx, { claimId }) {
    const { claim, reference, versionId } = await loadClaim(ctx, claimId);
    const subject = { type: 'claim', id: claim.id, key: '', policyId: claim.policyId, versionId };
    const material = {
      claimId: claim.id,
      status: claim.status,
      requirements: requirementsMaterial(claim),
      documents: documentsMaterial(claim),
    };
    const context = { claim, reference };
    if (!versionId) return { subject, material, context, skip: 'NOT_CONFIRMED' };
    const version = await policies.getOwnVersion(ctx, claim.policyId, versionId);
    const requirements = await sources.searchClauses(ctx, version, { types: ['requirement'], limit: 20 });
    if (requirements.length === 0) return { subject, material, context, skip: 'NO_REQUIREMENTS' };
    const items = claimItems(claim);
    const metadata = new Map((claim.documents ?? []).map((doc) => [doc.id, doc]));
    const lists = splitRequirements(requirements, items, metadata);
    return {
      subject,
      material: { ...material, requirementClauses: requirements.map((item) => item.id).sort() },
      context: { ...context, lists, items },
      skip: null,
      noCall: lists.missing.length === 0,
    };
  },

  async execute(ctx, { claimId }, plan) {
    const { lists, items } = plan.context;
    if (plan.noCall) {
      const row = await recordNoCall(ctx, {
        agent: 'document_check',
        policyId: plan.subject.policyId,
        policyVersionId: plan.subject.versionId,
        result: storedFrom(lists),
      });
      return { interactionId: row.id, runId: null, status: 'answered', mode: 'none' };
    }
    const reply = await advisor.checkClaimDocuments(ctx, claimId, items);
    if (reply.status !== 'provider_error')
      return { interactionId: reply.interactionId, runId: reply.runId, status: reply.status, mode: reply.mode };
    // El proveedor falló: la comprobación determinista se conserva, sin explicación.
    const row = await recordDegraded(ctx, {
      agent: 'document_check',
      policyId: plan.subject.policyId,
      policyVersionId: plan.subject.versionId,
      errorCode: reply.errorCode,
      result: storedFrom(lists),
    });
    return { interactionId: row.id, runId: null, status: 'provider_error', mode: 'none', errorCode: reply.errorCode };
  },
};
