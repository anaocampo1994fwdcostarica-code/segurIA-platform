// Orientación determinista de un trámite (ClaimAssistant) y comprobación de sus documentos
// (DocumentCheck) a partir de los datos guardados de la póliza. Sin modelo ni consentimiento de IA.
// Nunca aprueba ni declara suficiente un documento: solo dice si hay uno vinculado o parecido.
const claims = require('../claims-tracking/claims.service');
const policies = require('../insurance-policies/policy.service');
const interactions = require('./interaction.service');
const reader = require('./policy-reader.service');
const { buildPreanalysis } = require('./preanalysis');
const { GENERAL_LABEL, GENERAL_STEPS } = require('./policy-fallback');

const DISCLAIMER =
  'Orientación basada en su póliza. No aprueba documentos ni trámites; la decisión corresponde a la aseguradora.';
const LINKED = ['associated', 'pending_review', 'sufficient_orientative'];

async function policyData(ctx, claim) {
  try {
    const { activeVersionId } = await policies.getOwnPolicyReference(ctx, claim.policyId);
    // Sin versión activa (análisis sin confirmar) se usa la más reciente: cada dato va rotulado.
    const versionId =
      activeVersionId ??
      (await policies.get(ctx, claim.policyId)).versions.toSorted((a, b) => b.versionNumber - a.versionNumber)[0]?.id;
    return versionId ? await reader.loadPolicyFacts(ctx, claim.policyId, versionId) : null;
  } catch {
    // Sin documento legible queda lo registrado en el trámite.
    return null;
  }
}

/** Requisitos ya copiados al trámite (de cláusulas confirmadas), con su vínculo explícito. */
function registeredRequirements(claim) {
  const linked = new Set(
    (claim.requirementEvidence ?? []).filter((e) => LINKED.includes(e.reviewStatus)).map((e) => e.requirementId),
  );
  return (claim.requirements ?? []).map((item) => ({
    title: item.title,
    status: item.fulfilled || linked.has(item.id) ? 'linked' : 'missing',
    files: [],
  }));
}

/**
 * @returns {Promise<{ source: 'claim'|'policy'|'none', policyVersionId: string|null, requirements: object[],
 *   missingCount: number, steps: object[], deadlines: object[], note: string|null, disclaimer: string }>}
 */
async function orientation(ctx, claim, cache = new Map()) {
  if (!cache.has(claim.policyId)) cache.set(claim.policyId, policyData(ctx, claim));
  const data = await cache.get(claim.policyId);
  const plan =
    data &&
    data.annotate(
      buildPreanalysis({
        facts: data.facts,
        documents: (claim.documents ?? []).map((doc) => ({
          id: doc.id,
          filename: `${doc.filename} ${doc.category ?? ''}`,
        })),
        situation: { stage: 'after', serviceDate: claim.eventDate, serviceText: claim.careLabel ?? claim.title },
      }),
    );
  const registered = registeredRequirements(claim);
  const fromPolicy = (plan?.documents.forReimbursement ?? []).map((item) => ({
    title: item.title,
    status: item.status,
    files: item.onFile,
    page: item.page,
    quote: item.quote,
    confirmation: item.confirmation,
  }));
  const requirements = registered.length ? registered : fromPolicy;
  // Sin requisitos en el documento no se inventan pasos a partir de la nada.
  const steps = plan?.steps.filter((step) => step.quote) ?? [];
  return {
    source: registered.length ? 'claim' : fromPolicy.length ? 'policy' : 'none',
    policyVersionId: data?.versionId ?? null,
    requirements,
    missingCount: requirements.filter((item) => item.status === 'missing').length,
    // Nunca vacío: sin pasos en la póliza se entrega orientación general, rotulada.
    steps: steps.length ? steps : GENERAL_STEPS,
    stepsSource: steps.length ? 'policy_data' : 'general',
    stepsLabel: steps.length ? 'Leído de su póliza, sin análisis con IA' : GENERAL_LABEL,
    deadlines: plan?.deadlines ?? [],
    note: requirements.length ? null : 'La póliza de este trámite no detalla requisitos de reembolso.',
    disclaimer: DISCLAIMER,
  };
}

/** Faltantes por trámite abierto, para Mis documentos. Solo lectura: no registra nada. */
async function openClaimRequirements(ctx) {
  const own = (await claims.list(ctx)).filter((claim) => !['closed', 'paid', 'rejected'].includes(claim.status));
  const cache = new Map();
  return Promise.all(
    own.slice(0, 20).map(async (claim) => {
      const { source, requirements, missingCount, note } = await orientation(ctx, claim, cache);
      return {
        claimId: claim.id,
        claimTitle: claim.title,
        claimStatus: claim.status,
        source,
        requirements,
        missingCount,
        note,
      };
    }),
  );
}

/**
 * HU-29 a HU-36: deja constancia de la ejecución determinista cuando ocurre el evento del trámite
 * (nunca en un GET). Un fallo aquí no afecta a la operación de negocio.
 */
async function recordClaimRun(ctx, claimId) {
  const claim = await claims.get(ctx, claimId);
  const { policyVersionId, requirements, missingCount, steps, stepsSource, deadlines, source } = await orientation(
    ctx,
    claim,
  );
  const base = {
    policyId: claim.policyId,
    policyVersionId,
    promptVersion: 'sin-llamada',
    isSimulated: false,
    // Sin nada en la póliza la orientación es general: no cuenta como respondido.
    status: requirements.length || stepsSource === 'policy_data' ? 'answered' : 'insufficient_info',
  };
  await interactions.record(ctx, {
    ...base,
    agent: 'document_check',
    result: { engine: 'claim-orientation.v1', claimId, source, requirements, missingCount },
  });
  await interactions.record(ctx, {
    ...base,
    agent: 'claim_assistant',
    result: { engine: 'claim-orientation.v1', claimId, steps, deadlines },
  });
}

module.exports = { openClaimRequirements, orientation, recordClaimRun };
