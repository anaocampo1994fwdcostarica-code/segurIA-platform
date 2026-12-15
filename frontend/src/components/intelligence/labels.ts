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
/** Sin constancia de lectura completa no se puede afirmar que falte en todo el documento. */
export const notFoundText = (
  processing: { coverageStatus: "complete" | "partial" } | null | undefined,
) =>
  processing?.coverageStatus === "complete"
    ? "No encontrado en el documento"
    : "No encontrado en las páginas leídas";
export const CLAUSE_TYPES: Record<ClauseType, string> = {
  coverage: "Coberturas",
  exclusion: "Exclusiones",
  deductible: "Deducibles",
  copay: "Copagos y coaseguro",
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
  seguro_chat: "Asistente SegurIA",
  claim_assistant: "ClaimAssistant",
  financial_insights: "FinancialInsights",
  general: "Consulta general",
};
/** Nombres para el titular de cada área de análisis: sin nombres técnicos de agentes. */
export const AREA_LABELS: Record<string, string> = {
  policy_reader: "Lectura de su póliza",
  coverage_ai: "Análisis de coberturas",
  exclusion_ai: "Análisis de exclusiones",
  cost_advisor: "Estimación de gastos",
  document_check: "Revisión documental",
  seguro_chat: "SegurIA Asistente",
  claim_assistant: "Orientación del trámite",
  financial_insights: "Observaciones financieras",
  general: "Consulta general",
};
export const areaLabel = (value: string) =>
  Object.hasOwn(AREA_LABELS, value)
    ? (AREA_LABELS[value] as string)
    : "Análisis de SegurIA";
export const STATUS_LABELS: Record<string, string> = {
  answered: "Respondida",
  insufficient_info: "Información insuficiente",
  blocked_by_validator: "Descartada: no superó la verificación",
  provider_error: "No se pudo completar",
};
export const MODE_LABELS: Record<ReplyMode, string> = {
  live: "Procesado con inteligencia artificial",
  simulated: "Simulado (no lo produjo un modelo de IA real)",
  none: "Preparado por SegurIA, sin modelo de IA",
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
