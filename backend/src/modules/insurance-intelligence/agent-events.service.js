// API pública de insurance-intelligence hacia otros módulos (ADR 0034): emitir eventos de negocio que
// activan agentes y leer el panel del motor. La orquestación vive en ./orchestration y es de este
// módulo; el resto del backend solo importa este archivo (regla de límites de módulo).
const jobs = require('./orchestration/agent-jobs.service');
const metrics = require('./orchestration/ai-engine-metrics.service');

/** Nunca lanza: un fallo de IA no revierte ni retrasa la operación de negocio ya confirmada. */
const emitSafely = (ctx, event, payload) => jobs.emitSafely(ctx, event, payload);
/** ¿Hay ya un análisis reciente del trámite? Para no reencolar en cada alternancia de requisito. */
const hasRecentClaimAnalysis = (ctx, claimId, seconds) => jobs.hasRecentClaimAnalysis(ctx, claimId, seconds);
const getEngineOverview = (ctx, options) => metrics.getEngineOverview(ctx, options);
/** Lectura de resultados ya guardados; no encola trabajo ni llama al proveedor. */
const readPolicyGuidance = (ctx, versionId) =>
  jobs.views(
    ctx,
    ['coverage', 'exclusions'].map((kind) => ({
      kind,
      subjectType: 'policy_version',
      subjectId: versionId,
    })),
  );

module.exports = { emitSafely, getEngineOverview, hasRecentClaimAnalysis, readPolicyGuidance };
