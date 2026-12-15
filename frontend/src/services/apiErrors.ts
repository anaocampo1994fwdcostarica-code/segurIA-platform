// Traducción de errores de la API a mensajes seguros para la interfaz.
// Nunca se muestra el texto del servidor tal cual: se interpretan el código HTTP, el código
// de error y los campos de `detalles.fields`, y se devuelven textos propios en español.
import { ApiError } from "./api";
import type { FieldError } from "../types/api";

export type ErrorCategory =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "network"
  | "aborted"
  | "unexpected";

export function errorCategory(error: unknown): ErrorCategory {
  if (!(error instanceof ApiError)) return "unexpected";
  if (error.kind === "aborted") return "aborted";
  if (error.kind === "timeout") return "timeout";
  if (error.kind === "network") return "network";
  if (error.kind === "invalid_response") return "unexpected";
  switch (error.status) {
    case 400:
      return "validation";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 429:
      return "rate_limited";
    case 503:
      return "unavailable";
    default:
      return "unexpected";
  }
}

/** Mensaje de un error de campo, sin reutilizar el texto del servidor. */
export function fieldMessage(field: FieldError): string {
  const path = field.path.split(".")[0];
  if (path === "password") {
    return /común|repetitiva/i.test(field.message)
      ? "La contraseña es demasiado común o repetitiva. Elija una diferente."
      : "La contraseña no cumple los requisitos: entre 15 y 64 caracteres y hasta 72 bytes.";
  }
  if (path === "email") return "Ingrese un correo electrónico válido.";
  if (path === "fullName") return "Ingrese un nombre válido.";
  if (path === "legalDecisions")
    return "Revise las decisiones legales obligatorias.";
  return "Revise los datos del formulario.";
}

function waitText(error: ApiError) {
  const seconds = error.retryAfterSeconds;
  if (seconds && seconds > 0) {
    const minutes = Math.ceil(seconds / 60);
    return minutes <= 1
      ? " Intente nuevamente en un minuto."
      : ` Intente nuevamente en unos ${minutes} minutos.`;
  }
  return " Intente nuevamente más tarde.";
}

/** Mensajes comunes; cada pantalla agrega los casos propios (p. ej. 401 del login). */
export function describeApiError(error: unknown, fallback: string): string {
  const category = errorCategory(error);
  if (category === "validation" && error instanceof ApiError) {
    const [first] = error.fieldErrors;
    return first ? fieldMessage(first) : fallback;
  }
  if (category === "rate_limited" && error instanceof ApiError)
    return `Demasiadas solicitudes.${waitText(error)}`;
  if (category === "unavailable")
    return "El servicio no está disponible temporalmente. Intente nuevamente en unos minutos.";
  if (category === "timeout")
    return "El servidor tardó demasiado en responder. Intente nuevamente.";
  if (category === "network")
    return "No pudimos conectar con el servicio. Revise su conexión e intente nuevamente.";
  if (category === "forbidden")
    return "No pudimos validar el origen de la solicitud. Recargue la página e intente nuevamente.";
  return fallback;
}

const UPLOAD_MESSAGES: Record<string, string> = {
  DUPLICATE_POLICY_DOCUMENT:
    "Este PDF ya está asociado a una póliza de su cuenta. Ábrala desde «Consultar análisis anteriores».",
  FILE_TOO_LARGE:
    "El PDF supera el tamaño máximo de 15 MB. Elija un archivo más liviano.",
  INVALID_UPLOAD:
    "No recibimos un PDF válido. Seleccione un archivo PDF de hasta 15 MB.",
  INVALID_PDF_UPLOAD:
    "No recibimos un PDF válido. Seleccione un archivo PDF de hasta 15 MB.",
  INVALID_DOCUMENT: "Seleccione un archivo PDF válido.",
  INVALID_PDF_SIGNATURE:
    "El archivo no parece ser un PDF real. Verifique que no esté dañado ni sea otro tipo de archivo con extensión .pdf.",
  INVALID_PDF_CONTENT:
    "No pudimos leer el contenido del PDF. Puede estar dañado, protegido con contraseña o incompleto; pruebe con otra copia.",
  PDF_LIMIT_EXCEEDED:
    "El PDF supera los límites de lectura (200 páginas o demasiado texto). Divida el documento.",
  // El PDF no es la causa: los datos que envió la pantalla no coinciden con lo que espera el servidor.
  INVALID_POLICY:
    "El servidor no aceptó los datos de la carga; el problema no es su PDF. Es posible que el servicio esté desactualizado: avise a soporte.",
  DOCUMENT_STORAGE_UNAVAILABLE:
    "No pudimos guardar el documento en el almacenamiento privado. Inténtelo de nuevo; si persiste, contacte a soporte.",
};

/**
 * Mensajes para la carga de PDF. Distingue por código de error del backend (nunca se muestra
 * el texto del servidor). El texto de reserva queda solo para errores desconocidos.
 */
export function describeUploadError(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.kind === "timeout")
    return "La carga tardó más de 2 minutos. Compruebe su conexión e inténtelo de nuevo.";
  if (error.kind === "aborted") return "La carga fue cancelada.";
  if (error.kind === "http") {
    if (error.code && Object.hasOwn(UPLOAD_MESSAGES, error.code))
      return UPLOAD_MESSAGES[error.code] as string;
    if (error.status === 413) return UPLOAD_MESSAGES.FILE_TOO_LARGE as string;
    if (error.status === 401)
      return "Su sesión venció. Vuelva a intentarlo; si se le pide, inicie sesión de nuevo.";
    if (error.status && error.status >= 500 && error.status !== 503)
      return "El servidor tuvo un problema al procesar el documento. Inténtelo de nuevo en unos minutos.";
  }
  return describeApiError(error, fallback);
}
