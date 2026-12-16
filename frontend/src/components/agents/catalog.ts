// Fuente única de los ocho agentes (ADR 0038): identificadores, textos, clase funcional y
// rutas. La usan el catálogo, las páginas de agentes, resultados, avisos y navegación.
import type { IconName } from "../private/Icon";

export type AgentId =
  | "policy_reader"
  | "coverage_ai"
  | "exclusion_ai"
  | "cost_advisor"
  | "claim_assistant"
  | "document_check"
  | "financial_insights"
  | "seguro_chat";

export type AgentClass = "internal" | "hybrid" | "conversational";

export interface AgentInfo {
  id: AgentId;
  /** Nombre técnico del motor: siempre aparece debajo del nombre funcional. */
  name: string;
  /** Nombre funcional visible al asegurado. */
  title: string;
  description: string;
  icon: IconName;
  class: AgentClass;
  input: string;
  output: string;
  /** Qué proceso lo activa (catálogo cerrado de eventos, ADR 0034). */
  when: string;
  /** Flujo de negocio donde ocurre la acción, cuando existe. */
  flow?: { to: string; label: string };
}

export const AGENTS: readonly AgentInfo[] = [
  {
    id: "policy_reader",
    name: "PolicyReader",
    title: "Analizar mi póliza",
    description: "Resume y explica las condiciones de su contrato.",
    icon: "document",
    class: "internal",
    input: "Póliza y versión propias",
    output: "Resumen con datos y citas por página",
    when: "Al registrar una póliza o una versión nueva, y cuando usted pide la lectura.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "coverage_ai",
    name: "CoverageAI",
    title: "Consultar coberturas y beneficios",
    description:
      "Identifica los servicios que cubre su seguro, límites y condiciones.",
    icon: "policy",
    class: "internal",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
    when: "Cuando usted confirma el resumen de su póliza o hace una consulta.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "exclusion_ai",
    name: "ExclusionAI",
    title: "Exclusiones de mi seguro",
    description:
      "Muestra los servicios no cubiertos, restricciones y periodos de espera.",
    icon: "privacy",
    class: "internal",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
    when: "Cuando usted confirma el resumen de su póliza o hace una consulta.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "cost_advisor",
    name: "CostAdvisor",
    title: "Estimar costos",
    description:
      "Calcula cuánto podría cubrir el seguro y cuánto pagaría usted.",
    icon: "calculator",
    class: "hybrid",
    input: "Monto, deducible, copago y límites de la póliza",
    output: "Estimación o datos faltantes",
    when: "Solo cuando usted pide una estimación.",
    flow: { to: "/asegurado/estimar-costos", label: "Estimar costos" },
  },
  {
    id: "claim_assistant",
    name: "ClaimAssistant",
    title: "Orientación de trámites",
    description: "Le guía en preautorizaciones, reembolsos y otros trámites.",
    icon: "refund",
    class: "hybrid",
    input: "Tipo de trámite y póliza asociada",
    output: "Pasos con citas cuando existan",
    when: "Después de la revisión documental de un trámite, o cuando usted la pide.",
    flow: { to: "/asegurado/reembolsos", label: "Mis reembolsos" },
  },
  {
    id: "document_check",
    name: "DocumentCheck",
    title: "Revisar mis documentos",
    description: "Verifica sus documentos y le indica qué falta.",
    icon: "document",
    class: "internal",
    input: "Tipo de trámite y documentos entregados",
    output: "Lista de faltantes, sin aprobar el trámite",
    when: "Al crear un trámite, adjuntar un documento o cambiar su estado, y cuando usted lo pide.",
    flow: { to: "/asegurado/reembolsos", label: "Mis reembolsos" },
  },
  {
    id: "financial_insights",
    name: "FinancialInsights",
    title: "Resumen de mis finanzas",
    description: "Analiza con IA sus gastos, reembolsos y montos pendientes.",
    icon: "finance",
    class: "internal",
    input: "Sus gastos y filtros de período",
    output: "Resumen de datos propios o aviso de falta de datos",
    when: "Cuando usted pide el resumen de sus gastos.",
    flow: { to: "/asegurado/finanzas", label: "Mis finanzas" },
  },
  {
    id: "seguro_chat",
    name: "SeguroChat",
    title: "Asistente de seguros",
    description: "Responde sus preguntas y le orienta en todo momento.",
    icon: "copilot",
    class: "conversational",
    input: "Pregunta y póliza seleccionada",
    output: "Respuesta con citas o abstención",
    when: "Cada vez que usted envía una consulta.",
  },
];

export const AGENTS_PATH = "/asegurado/agentes";
export const CHAT_PATH = "/asegurado/copilot";
export const OPEN_FLOATING_CHAT_EVENT = "seguria:open-floating-chat";
export const AI_BADGE_LABEL = "✨ IA";
/** Avisos que informan de una tarea ejecutada por un agente. */
export const NOTIFICATION_AGENT: Partial<Record<string, AgentId>> = {
  policy_processed: "policy_reader",
};

/** SeguroChat no tiene página propia: su pantalla es la conversación. */
export const agentPath = (id: AgentId) =>
  id === "seguro_chat" ? CHAT_PATH : `${AGENTS_PATH}/${id}`;

export const findAgent = (id: string | undefined) =>
  AGENTS.find((agent) => agent.id === id);

const STATUS_LABELS: Record<string, string> = {
  answered: "Respondida",
  ready: "Lista",
  succeeded: "Completada",
  needs_review: "Requiere su revisión",
  processing: "En proceso",
  not_started: "Aún no iniciada",
  insufficient_info: "Información insuficiente; se abstuvo",
  blocked_by_validator: "Respuesta descartada por verificación",
  provider_error: "No se pudo completar",
  queued: "En espera",
  waiting_user: "Requiere una acción",
  unavailable: "No disponible",
  failed: "No se pudo completar",
};
export const statusLabel = (value: string) =>
  STATUS_LABELS[value] ?? "Consultada";
