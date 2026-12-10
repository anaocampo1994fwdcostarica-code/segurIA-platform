// Listas cerradas de la orquestación (ADR 0034). Lo que no esté aquí no se guarda ni se expone.
const WORK_AGENTS = Object.freeze([
  'policy_reader',
  'coverage_ai',
  'exclusion_ai',
  'cost_advisor',
  'document_check',
  'claim_assistant',
  'financial_insights',
]);

const SKIP_REASONS = Object.freeze([
  'CONSENT_REQUIRED',
  'CONSENT_REVOKED',
  'QUOTA',
  'AUTO_LIMIT',
  'BUDGET',
  'NO_SOURCES',
  'NO_DATA',
  'NO_REQUIREMENTS',
  'NOT_CONFIRMED',
  'TERMINAL_STATE',
  'RESULT_CURRENT',
  'AI_DISABLED',
  'AWAITING_AUTHORIZATION',
]);

// Solo códigos de error de negocio conocidos. Nunca mensajes ni texto del proveedor.
const ERROR_CODES = Object.freeze([
  'AI_UNAVAILABLE',
  'AI_REAL_NOT_AUTHORIZED',
  'AI_PROVIDER_ERROR',
  'AI_INVALID_RESPONSE',
  'AI_TRUNCATED',
  'AI_TIMEOUT',
  'AI_BUSY',
  'AI_BUDGET_EXHAUSTED',
  'AI_QUOTA_EXCEEDED',
  'AI_CONSENT_REQUIRED',
  'AI_DEMO_SYNTHETIC_ONLY',
  'AI_INPUT_TOO_LARGE',
  'DOCUMENT_WITHOUT_TEXT',
  'PROCESSING_ATTEMPTS_EXCEEDED',
  'PROCESSING_IN_PROGRESS',
  'ANALYSIS_NOT_READY',
  'POLICY_VERSION_UNAVAILABLE',
  'NOT_FOUND',
  'JOB_ORPHANED',
  'PROCESSING_ERROR',
]);
const KNOWN_ERROR_CODES = new Set(ERROR_CODES);

/** Código seguro para guardar y mostrar: de la lista blanca o PROCESSING_ERROR. */
const safeErrorCode = (error) => (KNOWN_ERROR_CODES.has(error?.code) ? error.code : 'PROCESSING_ERROR');

// Estados del trámite en los que ClaimAssistant ya no orienta.
const TERMINAL_CLAIM_STATES = Object.freeze(['approved', 'partially_approved', 'rejected', 'paid', 'closed']);

module.exports = { ERROR_CODES, KNOWN_ERROR_CODES, SKIP_REASONS, TERMINAL_CLAIM_STATES, WORK_AGENTS, safeErrorCode };
