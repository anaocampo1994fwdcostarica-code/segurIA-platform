// Mensajes propios para los códigos de error de IA y Knowledge. Como en apiErrors.ts,
// nunca se muestra el texto que envía el servidor.
import { ApiError } from "./api";
import { describeApiError } from "./apiErrors";

export const AI_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AI_CONSENT_REQUIRED:
    "Debe autorizar el procesamiento con IA antes de continuar.",
  AI_REAL_NOT_AUTHORIZED:
    "El procesamiento con IA real no está autorizado. No se generó ningún resultado nuevo.",
  AI_UNAVAILABLE:
    "Proveedor no disponible: la IA no está disponible en este momento.",
  AI_STORAGE_UNAVAILABLE:
    "No es posible guardar resultados de IA de forma segura en este momento.",
  AI_PROVIDER_ERROR:
    "Proveedor no disponible: respondió con un error. Puede intentarlo de nuevo más tarde.",
  AI_INVALID_RESPONSE:
    "La respuesta de la IA no superó la validación y se descartó.",
  AI_TRUNCATED:
    "La respuesta de la IA quedó incompleta y se descartó. Intente con una consulta más breve.",
  AI_TIMEOUT: "La IA tardó demasiado en responder.",
  AI_BUSY: "La IA está atendiendo muchas consultas. Intente en unos minutos.",
  AI_QUOTA_EXCEEDED: "Alcanzó el límite diario de consultas con IA.",
  AI_BUDGET_EXHAUSTED:
    "Se agotó el presupuesto disponible para consultas con IA. Intente más adelante.",
  POLICY_VERSION_UNAVAILABLE:
    "La póliza no tiene una versión vigente para consultar.",
  RATE_LIMITED: "Demasiadas solicitudes. Espere un momento e intente de nuevo.",
  PROCESSING_IN_PROGRESS:
    "El análisis ya está en proceso. El resumen aparecerá cuando termine.",
  ANALYSIS_ALREADY_CONFIRMED:
    "El análisis ya estaba confirmado. Use «Volver a analizar con IA» si desea una nueva lectura.",
  PROCESSING_ATTEMPTS_EXCEEDED:
    "Se alcanzó el máximo de intentos de análisis con IA para este documento. No se omitieron secciones por este límite; puede volver a leer el PDF sin modelo o cargar una nueva versión.",
  ANALYSIS_NOT_READY: "No hay un análisis pendiente de confirmación.",
  ANALYSIS_CHANGED:
    "El análisis cambió mientras lo veía. Revise el resumen actual antes de confirmar.",
  ANALYSIS_INTERRUPTED: "El análisis se interrumpió antes de terminar.",
  CONVERSATION_LIMIT:
    "Alcanzó el máximo de conversaciones. Elimine alguna para crear otra.",
  CONVERSATION_FULL:
    "Esta conversación alcanzó su límite de mensajes. Cree una nueva.",
  DOCUMENT_WITHOUT_TEXT:
    "El PDF no tiene texto que se pueda leer (posiblemente es un documento escaneado).",
  AI_INPUT_TOO_LARGE:
    "La información a procesar supera el límite permitido para la IA.",
  NO_CITABLE_CLAUSES:
    "No se encontraron cláusulas que se pudieran citar textualmente.",
  CONSENT_UNAVAILABLE: "La autorización de IA no está disponible.",
  CONSENT_NOT_GRANTED: "No hay una autorización vigente que revocar.",
  INVALID_VISIBILITY: "La visibilidad elegida no corresponde a su rol.",
  INVALID_ARTICLE_TRANSITION: "El artículo ya no es un borrador.",
};

export function describeAiError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code && Object.hasOwn(AI_ERROR_MESSAGES, error.code))
      return AI_ERROR_MESSAGES[error.code] ?? fallback;
    if (error.kind === "timeout")
      return "El servidor tardó demasiado en responder. La operación podría haberse registrado: revise antes de repetirla.";
  }
  return describeApiError(error, fallback);
}
