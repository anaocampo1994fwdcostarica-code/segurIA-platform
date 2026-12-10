import type {
  AiEngineAgent,
  AiEngineOverview,
} from "../../services/platformService";
import { formatMoney } from "../../utils/format";

/** Rótulos en español del panel «Motor de inteligencia artificial» (solo administración). */
export const agentInfo: Record<string, { name: string; duty: string }> = {
  policy_reader: {
    name: "Lector de pólizas",
    duty: "Extrae las cláusulas verificables de cada versión de póliza para su confirmación humana.",
  },
  coverage_ai: {
    name: "Perfil de coberturas",
    duty: "Resume las coberturas vigentes con cita a la cláusula de origen.",
  },
  exclusion_ai: {
    name: "Perfil de exclusiones",
    duty: "Resume exclusiones, límites y plazos de las cláusulas vigentes.",
  },
  cost_advisor: {
    name: "Estimación de gasto",
    duty: "Explica la estimación de gasto calculada sobre los parámetros de la póliza.",
  },
  document_check: {
    name: "Revisión documental",
    duty: "Explica qué requisitos documentales faltan en un trámite de reembolso.",
  },
  claim_assistant: {
    name: "Orientación de trámites",
    duty: "Orienta sobre los próximos pasos y fechas de un trámite, sin prometer plazos ni pagos.",
  },
  financial_insights: {
    name: "Análisis financiero",
    duty: "Explica los indicadores financieros del titular a partir de cifras ya calculadas.",
  },
  seguro_chat: {
    name: "Asistente conversacional",
    duty: "Responde en conversación y delega en los demás agentes cuando corresponde.",
  },
};
export const kindLabels = {
  model: "Razonamiento del modelo",
  hybrid: "Híbrido (cálculo y modelo)",
} as const;
export const stopReasonLabels: Record<string, string> = {
  final: "Respuesta final",
  abstention: "Abstención",
  step_limit: "Límite de pasos",
  tool_limit: "Límite de herramientas",
  invalid_decisions: "Decisiones inválidas",
};
export const providerLabels: Record<string, string> = {
  deepseek: "DeepSeek",
  simulated: "Simulado",
  disabled: "Desactivado",
  live: "Real",
};
export const periodOptions: Array<[string, string]> = [
  ["1", "Últimas 24 horas"],
  ["7", "Últimos 7 días"],
  ["30", "Últimos 30 días"],
];
export const NO_DATA = "Sin datos";
const number = new Intl.NumberFormat("es-CR");
export const count = (value: number | null | undefined) =>
  typeof value === "number" ? number.format(value) : NO_DATA;
export const ms = (value: number | null | undefined) =>
  typeof value === "number"
    ? `${number.format(Math.round(value))} ms`
    : NO_DATA;
export const usd = (value: string | null | undefined) =>
  value ? formatMoney(value, "USD") : NO_DATA;
/** La tasa se calcula con ejecuciones reales; sin ejecuciones no hay tasa. */
export const successPercent = (succeeded: number, runs: number) =>
  runs > 0
    ? `${new Intl.NumberFormat("es-CR", { maximumFractionDigits: 1 }).format((succeeded / runs) * 100)} %`
    : NO_DATA;

type Tone = "success" | "warning" | "error" | "info";

/** El estado se deduce solo de los conteos reales devueltos por la API. */
export function operationalState(
  agent: AiEngineAgent,
  provider: AiEngineOverview["provider"],
): { label: string; tone: Tone } {
  if (provider.mode === "disabled")
    return { label: "IA desactivada", tone: "warning" };
  if (agent.runs === 0) return { label: "Sin actividad", tone: "info" };
  if (agent.failed === 0) return { label: "Operativo", tone: "success" };
  if (agent.succeeded === 0) return { label: "Con errores", tone: "error" };
  return { label: "Con incidencias", tone: "warning" };
}
