// Textos para el titular: lenguaje sencillo, trato de usted y sin nombres técnicos.
import type { InsightKind, InsightView } from "../../types/insights";

export const INSIGHT_TITLES: Record<InsightKind, string> = {
  coverage: "Coberturas de su póliza",
  exclusions: "Exclusiones, límites y plazos",
  document_check: "Qué le falta entregar",
  claim_guidance: "Orientación sobre su trámite",
  financial: "Observaciones sobre sus finanzas",
  cost: "Estimación de gastos",
};

type Tone = "info" | "success" | "warning" | "error";
export interface InsightState {
  label: string;
  tone: Tone;
  message: string | null;
}

const NO_INFO = new Set(["NO_SOURCES", "NO_DATA", "NO_REQUIREMENTS"]);
const REASON_MESSAGES: Record<string, string> = {
  CONSENT_REQUIRED:
    "Para preparar este análisis necesitamos su autorización para usar inteligencia artificial.",
  NOT_CONFIRMED:
    "Primero revise y confirme la información extraída de su póliza.",
  QUOTA: "Alcanzó el límite diario de análisis. Podrá solicitarlo mañana.",
  BUDGET:
    "El servicio de análisis no está disponible por ahora. Intente más adelante.",
  AI_DISABLED: "El análisis con inteligencia artificial no está activo.",
  NO_SOURCES:
    "No hay información suficiente en su póliza para preparar este análisis.",
  NO_DATA: "No hay información suficiente para preparar este análisis todavía.",
  NO_REQUIREMENTS:
    "No hay información suficiente: la póliza no tiene requisitos documentales confirmados.",
  TERMINAL_STATE: "Este trámite ya terminó; no se prepara más orientación.",
  PROVIDER_ERROR:
    "No pudimos completar el análisis. Puede intentarlo de nuevo.",
  ATTEMPTS_EXCEEDED: "Se alcanzó el máximo de intentos para este análisis.",
};

/** Estado visible de un resultado: etiqueta, tono y mensaje explicativo. */
export function describeInsight(view: InsightView<unknown>): InsightState {
  const message = view.reason ? (REASON_MESSAGES[view.reason] ?? null) : null;
  if (view.reason && NO_INFO.has(view.reason))
    return { label: "Sin información suficiente", tone: "info", message };
  switch (view.status) {
    case "queued":
      return {
        label: "En proceso",
        tone: "info",
        message:
          "Estamos preparando este análisis. Vuelva a revisar en unos momentos.",
      };
    case "ready":
      return view.stale
        ? {
            label: "Desactualizado",
            tone: "warning",
            message:
              "Sus datos cambiaron después de este análisis. Puede actualizarlo cuando lo desee.",
          }
        : { label: "Actualizado", tone: "success", message: null };
    case "waiting_user":
      if (view.reason === "AWAITING_AUTHORIZATION")
        return {
          label: "Pendiente",
          tone: "warning",
          message: `Pendiente: el procesamiento con IA real no está autorizado. La solicitud se conserva y ${
            view.data === null
              ? "no se ha generado ningún resultado."
              : "se muestra el resultado anterior."
          }`,
        };
      return {
        label:
          view.reason === "CONSENT_REQUIRED"
            ? "Requiere su autorización"
            : "Requiere su confirmación",
        tone: "warning",
        message,
      };
    case "unavailable":
      return { label: "No disponible", tone: "warning", message };
    case "failed":
      return {
        label: "No se completó",
        tone: "error",
        message: message ?? REASON_MESSAGES.PROVIDER_ERROR ?? null,
      };
    default:
      return {
        label: "Sin análisis",
        tone: "info",
        message: "Todavía no se ha preparado este análisis.",
      };
  }
}

/** Texto del botón explícito según el estado de los resultados que controla. */
export function refreshLabel(views: ReadonlyArray<InsightView<unknown>>) {
  if (views.some((view) => view.status === "failed"))
    return "Reintentar análisis";
  if (
    views.every(
      (view) =>
        view.status === "not_started" ||
        (view.reason === "AWAITING_AUTHORIZATION" && view.data === null),
    )
  )
    return "Solicitar análisis";
  return "Actualizar análisis";
}

export const ORIGIN_NOTES = {
  live: "Procesado con inteligencia artificial. Es orientación: verifíquela con las citas y sus documentos.",
  simulated:
    "Resultado simulado: no lo produjo un modelo de inteligencia artificial real. Solo es una demostración.",
  none: "Preparado por SegurIA a partir de sus datos, sin consultar un modelo de inteligencia artificial.",
} as const;
