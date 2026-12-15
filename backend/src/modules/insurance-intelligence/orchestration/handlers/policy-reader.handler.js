// PolicyReader: envuelve reader.analyze, la MISMA ruta de código del análisis explícito. El PDF se
// lee una sola vez: si ya hay un análisis (o se está leyendo), no se vuelve a leer salvo `reprocess`.
const documents = require('../../../document-management/document.service');
const policies = require('../../../insurance-policies/policy.service');
const reader = require('../../policy-reader.service');

module.exports = {
  agent: 'policy_reader',
  kind: null,
  subjectType: 'policy_version',
  payloadFromJob: (job) => ({ policyId: job.policyId, versionId: job.subjectId }),

  async plan(ctx, { policyId, versionId, reprocess = false }) {
    const version = await policies.getOwnVersion(ctx, policyId, versionId);
    const reading = await documents.getReadingJob(ctx, version.documentId);
    const subject = { type: 'policy_version', id: version.versionId, key: '', policyId, versionId: version.versionId };
    // El reanálisis explícito añade el contador de intentos del documento: cada uno es una huella nueva.
    const material = {
      documentId: version.documentId,
      versionId: version.versionId,
      ...(reprocess && { reprocessAfterAttempts: reading?.attempts ?? 0 }),
    };
    const alreadyRead = reading && ['succeeded', 'needs_review', 'processing'].includes(reading.status);
    return { subject, material, skip: alreadyRead && !reprocess ? 'RESULT_CURRENT' : null, noCall: false };
  },

  async execute(ctx, { policyId, versionId, reprocess = false }) {
    // `run` es null solo si no hubo lectura nueva (ya existía o la tiene otro proceso): sin llamada, sin
    // traza que enlazar. Con lectura, el trabajo apunta a la ejecución e interacción reales (sin duplicar).
    const { analysis, run } = await reader.analyzeTracked(ctx, policyId, versionId, { reprocess });
    return {
      interactionId: run?.interactionId ?? null,
      runId: run?.runId ?? null,
      status: analysis.status,
      mode: analysis.mode ?? null,
    };
  },
};
