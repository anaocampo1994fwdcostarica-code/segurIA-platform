// Límites duros (ADR 0032). Se comparten entre una ejecución y sus delegaciones: invocar otro
// agente nunca reinicia el presupuesto de pasos, herramientas, tiempo ni tokens.
const env = require('../../../config/env');

// Valores conservadores: la tarea típica es «consultar una o dos fuentes y finalizar». Cada
// decisión es una llamada con reserva propia del presupuesto (ADR 0024).
const AGENT_LIMITS = Object.freeze({
  seguro_chat: { decisions: 4, toolCalls: 5 },
  coverage_ai: { decisions: 4, toolCalls: 4 },
  exclusion_ai: { decisions: 4, toolCalls: 4 },
  claim_assistant: { decisions: 4, toolCalls: 4 },
  cost_advisor: { decisions: 4, toolCalls: 4 },
  document_check: { decisions: 4, toolCalls: 4 },
  financial_insights: { decisions: 4, toolCalls: 4 },
  // Metadatos, análisis previo, hasta dos lecturas, cierre y un margen de corrección.
  policy_reader: { decisions: 6, toolCalls: 5 },
});

// Topes globales de una ejecución de usuario, delegaciones incluidas.
const GLOBAL = Object.freeze({ decisions: 7, toolCalls: 9, depth: 1, delegations: 2, durationMs: 60_000 });

const REPEAT_LIMIT = 2;
const INVALID_LIMIT = 2;

/** Contador compartido. `inputTokens` es una cota alta (bytes), igual que la de la reserva. */
function createSharedBudget(agentId, { now = Date.now() } = {}) {
  const own = AGENT_LIMITS[agentId];
  return {
    maxDecisions: Math.max(own.decisions, GLOBAL.decisions),
    maxToolCalls: Math.max(own.toolCalls, GLOBAL.toolCalls),
    maxInputTokens: env.AI_MAX_INPUT_TOKENS * 2,
    deadline: now + GLOBAL.durationMs,
    decisions: 0,
    toolCalls: 0,
    delegations: 0,
    inputTokens: 0,
    quotaConsumed: false,
  };
}

/** Motivo de parada antes de pedir otra decisión, o null si todavía hay margen. */
function exhausted(shared, own, ownLimits, depth = 0, now = Date.now()) {
  if (now >= shared.deadline) return 'time_limit';
  if (own.decisions >= ownLimits.decisions || shared.decisions >= shared.maxDecisions - depth) return 'step_limit';
  if (shared.inputTokens >= shared.maxInputTokens) return 'token_limit';
  return null;
}

module.exports = { AGENT_LIMITS, GLOBAL, INVALID_LIMIT, REPEAT_LIMIT, createSharedBudget, exhausted };
