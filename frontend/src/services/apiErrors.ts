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

/**
 * Mensajes para la carga de PDF. Distingue por código de error del backend (nunca se muestra
 * el texto del servidor) y recurre a describeApiError para red, tiempo límite y demás casos.
 */
export function describeUploadError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.kind === "http") {
    if (error.code === "DUPLICATE_POLICY_DOCUMENT")
      return "Este PDF ya está asociado a una póliza. Abrimos el análisis de ese documento.";
    if (error.status === 413 || error.code === "FILE_TOO_LARGE")
      return "El PDF supera el tamaño máximo de 15 MB. Elija un archivo más liviano.";
    if (error.status === 503 && error.code === "DOCUMENT_STORAGE_UNAVAILABLE")
      return "No pudimos guardar el documento en el almacenamiento privado. Inténtelo de nuevo; si persiste, contacte a soporte.";
    if (error.code === "INVALID_PDF_UPLOAD" || error.code === "INVALID_UPLOAD")
      return "No recibimos un PDF válido. Seleccione un archivo PDF de hasta 15 MB.";
    if (error.code === "INVALID_PDF_SIGNATURE")
      return "El archivo no parece ser un PDF real. Verifique que no esté dañado ni sea otro tipo de archivo con extensión .pdf.";
    if (error.code === "INVALID_PDF_CONTENT")
      return "No pudimos leer el contenido del PDF. Puede estar dañado, protegido con contraseña o incompleto; pruebe con otra copia.";
    if (error.status === 401)
      return "Su sesión expiró. Inicie sesión de nuevo e intente guardar el documento.";
    if (error.status && error.status >= 500 && error.status !== 503)
      return "El servidor tuvo un problema al procesar el documento. Inténtelo de nuevo en unos minutos.";
  }
  return describeApiError(error, fallback);
}
