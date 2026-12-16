// Límites duros (ADR 0032). Se comparten entre una ejecución y sus delegaciones: invocar otro
// agente nunca reinicia el presupuesto de pasos, herramientas, tiempo ni tokens.
const { createMeter } = require('./meter');

// Valores conservadores: la tarea típica es «consultar una o dos fuentes y finalizar». Cada
// decisión es una llamada con reserva propia del presupuesto (ADR 0024).
const AGENT_LIMITS = Object.freeze({
  seguro_chat: { decisions: 4, toolCalls: 5 },
  coverage_ai: { decisions: 4, toolCalls: 4 },
  // Las exclusiones son muchas (decenas de cláusulas): con 4 decisiones una de seis ejecuciones reales cerró por límite.
  exclusion_ai: { decisions: 5, toolCalls: 5 },
  claim_assistant: { decisions: 4, toolCalls: 4 },
  cost_advisor: { decisions: 4, toolCalls: 4 },
  document_check: { decisions: 4, toolCalls: 4 },
  financial_insights: { decisions: 4, toolCalls: 4 },
  // Cota compartida de hasta cinco segmentos por póliza; el medidor monetario sigue limitando
  // el análisis completo a sus topes existentes de llamadas, tokens y costo.
  policy_reader: { decisions: 40, toolCalls: 30 },
});

// Los topes de consumo del proveedor (llamadas con reintentos, tokens y costo) están en meter.js.
// Topes globales de una ejecución de usuario, delegaciones incluidas.
const GLOBAL = Object.freeze({ decisions: 7, toolCalls: 9, depth: 1, delegations: 2, durationMs: 60_000 });

// Consultas equivalentes que se contestan con el resultado anterior antes de forzar el cierre.
const REPEAT_LIMIT = 2;
// Respuestas sin llamada o con contrato de control inválido que se toleran antes de detener.
const INVALID_LIMIT = 2;
// Errores de protocolo con herramientas (nombre inexistente, JSON o argumentos inválidos).
const PROTOCOL_LIMIT = 3;
// Turnos de corrección (repetición contestada o error de protocolo) que no gastan pasos propios.
const RECOVERY_LIMIT = 3;

/** Contador compartido por la ejecución y sus delegaciones; `meter` mide el consumo del modelo. */
function createSharedBudget(agentId, { now = Date.now(), meter = createMeter() } = {}) {
  const own = AGENT_LIMITS[agentId];
  return {
    maxDecisions: Math.max(own.decisions, GLOBAL.decisions),
    maxToolCalls: Math.max(own.toolCalls, GLOBAL.toolCalls),
    deadline: now + GLOBAL.durationMs,
    decisions: 0,
    toolCalls: 0,
    delegations: 0,
    meter,
    quotaConsumed: false,
  };
}

/** Motivo de parada antes de pedir otra decisión, o null si todavía hay margen. */
function exhausted(shared, own, ownLimits, depth = 0, now = Date.now()) {
  if (now >= shared.deadline) return 'time_limit';
  if (own.decisions >= ownLimits.decisions || shared.decisions >= shared.maxDecisions - depth) return 'step_limit';
  return null;
}

module.exports = {
  AGENT_LIMITS,
  GLOBAL,
  INVALID_LIMIT,
  PROTOCOL_LIMIT,
  RECOVERY_LIMIT,
  REPEAT_LIMIT,
  createSharedBudget,
  exhausted,
};
