// Fuente única de los ocho agentes (ADR 0038): identificadores, textos, clase funcional y
// rutas. La usan el catálogo, la página de cada agente y el menú lateral.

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
  /** Nombre técnico del agente (texto secundario en el menú). */
  name: string;
  /** Nombre corto en español para el menú lateral (ADR 0038, enmienda 2). */
  title: string;
  class: AgentClass;
  use: string;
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
    class: "internal",
    use: "Resume los datos y condiciones que aparecen en su póliza.",
    input: "Póliza y versión propias",
    output: "Resumen con datos y citas por página",
    when: "Al registrar una póliza o una versión nueva, y cuando usted pide la lectura.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "coverage_ai",
    name: "CoverageAI",
    title: "Coberturas",
    class: "internal",
    use: "Consulta coberturas y límites de su póliza.",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
    when: "Cuando usted confirma el resumen de su póliza o hace una consulta.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "exclusion_ai",
    name: "ExclusionAI",
    title: "Exclusiones",
    class: "internal",
    use: "Consulta exclusiones y períodos de espera.",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
    when: "Cuando usted confirma el resumen de su póliza o hace una consulta.",
    flow: { to: "/asegurado/polizas", label: "Analizar mi póliza" },
  },
  {
    id: "cost_advisor",
    name: "CostAdvisor",
    title: "Estimar costos",
    class: "hybrid",
    use: "Estima un gasto según los datos confirmados de su póliza.",
    input: "Monto, deducible, copago y límites de la póliza",
    output: "Estimación o datos faltantes",
    when: "Solo cuando usted pide una estimación.",
    flow: { to: "/asegurado/estimar-costos", label: "Estimar costos" },
  },
  {
    id: "claim_assistant",
    name: "ClaimAssistant",
    title: "Orientar trámites",
    class: "hybrid",
    use: "Orienta sobre los siguientes pasos de un trámite propio.",
    input: "Tipo de trámite y póliza asociada",
    output: "Pasos con citas cuando existan",
    when: "Después de la revisión documental de un trámite, o cuando usted la pide.",
    flow: { to: "/asegurado/reembolsos", label: "Mis reembolsos" },
  },
  {
    id: "document_check",
    name: "DocumentCheck",
    title: "Revisar documentos",
    class: "internal",
    use: "Indica qué documentos faltan para un trámite.",
    input: "Tipo de trámite y documentos entregados",
    output: "Lista de faltantes, sin aprobar el trámite",
    when: "Al crear un trámite, adjuntar un documento o cambiar su estado, y cuando usted lo pide.",
    flow: { to: "/asegurado/reembolsos", label: "Mis reembolsos" },
  },
  {
    id: "financial_insights",
    name: "FinancialInsights",
    title: "Mis finanzas",
    class: "internal",
    use: "Control de gastos y reembolsos: resume sus movimientos de gastos registrados.",
    input: "Sus gastos y filtros de período",
    output: "Resumen de datos propios o aviso de falta de datos",
    when: "Cuando usted pide el resumen de sus gastos.",
    flow: { to: "/asegurado/finanzas", label: "Mis finanzas" },
  },
  {
    id: "seguro_chat",
    name: "SeguroChat",
    title: "SeguroChat",
    class: "conversational",
    use: "Responde preguntas sobre una póliza propia.",
    input: "Pregunta y póliza seleccionada",
    output: "Respuesta con citas o abstención",
    when: "Cada vez que usted envía una consulta.",
  },
];

export const AGENT_GROUPS: readonly {
  class: AgentClass;
  title: string;
  description: string;
}[] = [
  {
    class: "internal",
    title: "Motores internos",
    description:
      "El sistema los activa dentro de sus procesos de póliza, trámites o finanzas.",
  },
  {
    class: "hybrid",
    title: "Híbridos guiados",
    description:
      "Usted aporta o confirma el contexto; los cálculos y validaciones los controla el sistema.",
  },
  {
    class: "conversational",
    title: "Conversacional",
    description: "Usted inicia cada consulta desde la conversación.",
  },
];

export const AGENTS_PATH = "/asegurado/agentes";
export const CHAT_PATH = "/asegurado/copilot";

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
