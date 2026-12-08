import type { PolicyType } from "../../services/insuranceService";
import type {
  ClauseType,
  ReplyMode,
  StopReason,
} from "../../services/intelligenceService";

export const POLICY_TYPES: Record<PolicyType, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};
/** Un valor desconocido (p. ej. una categoría libre) se muestra tal cual. */
export const policyTypeLabel = (value: string) =>
  Object.hasOwn(POLICY_TYPES, value)
    ? POLICY_TYPES[value as PolicyType]
    : value;
export const CLAUSE_TYPES: Record<ClauseType, string> = {
  coverage: "Coberturas",
  exclusion: "Exclusiones",
  deductible: "Deducibles",
  copay: "Copagos",
  limit: "Límites",
  requirement: "Requisitos",
  waiting_period: "Periodos de espera",
};
/** Nombres de agentes y de rutas del chat. */
export const AGENT_NAMES: Record<string, string> = {
  policy_reader: "PolicyReader",
  coverage_ai: "CoverageAI",
  exclusion_ai: "ExclusionAI",
  cost_advisor: "CostAdvisor",
  document_check: "DocumentCheck",
  seguro_chat: "SeguroChat",
  claim_assistant: "ClaimAssistant",
  financial_insights: "FinancialInsights",
  general: "Consulta general",
};
export const STATUS_LABELS: Record<string, string> = {
  answered: "Respondida",
  insufficient_info: "Información insuficiente",
  blocked_by_validator: "Descartada por el validador",
  provider_error: "Error del proveedor",
};
export const MODE_LABELS: Record<ReplyMode, string> = {
  live: "Real (con modelo de IA)",
  simulated: "Simulada (sin modelo de IA)",
  none: "Sin llamada a un modelo de IA",
};
const limit = (what: string) => `Se detuvo en un límite de seguridad (${what})`;
export const STOP_LABELS: Record<StopReason, string> = {
  final: "Respuesta completada",
  clarification: "Pidió una aclaración",
  abstention: "Se abstuvo",
  step_limit: limit("pasos"),
  tool_limit: limit("herramientas"),
  time_limit: limit("tiempo"),
  token_limit: limit("consumo"),
  repetition_limit: limit("repetición"),
  invalid_decisions: limit("decisiones no válidas"),
};
export const formatDate = (value: string) =>
  new Date(value).toLocaleString("es-CR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
