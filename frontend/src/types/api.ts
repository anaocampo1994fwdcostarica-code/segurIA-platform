// Contratos de la API tal como los implementa hoy el backend
// (backend/src/app.js y backend/src/middlewares/error-handler.js).

/**
 * Formato único de error del backend: { error, message, detalles? }.
 * Los errores de validación (registro, login, restablecimiento) envían
 * `detalles: { fields: [{ path, message }] }` (backend auth.schema.js y registration.schema.js).
 */
export interface ApiErrorBody {
  error: string;
  message: string;
  detalles?: unknown;
}

/** Error de validación de un campo, ya normalizado. */
export interface FieldError {
  path: string;
  message: string;
}

const MAX_FIELD_ERRORS = 20;
const MAX_TEXT = 300;

function toFieldError(value: unknown): FieldError | null {
  if (typeof value !== "object" || value === null) return null;
  const item = value as Record<string, unknown>;
  // Contrato real: { path, message }. Se acepta también el formato histórico { campo, mensaje }.
  const path = typeof item.path === "string" ? item.path : item.campo;
  const message =
    typeof item.message === "string" ? item.message : item.mensaje;
  if (typeof path !== "string" || typeof message !== "string") return null;
  return { path: path.slice(0, MAX_TEXT), message: message.slice(0, MAX_TEXT) };
}

/**
 * Extrae errores por campo de `detalles` sin confiar en su forma: entradas inválidas se
 * descartan y los textos se limitan. El resultado se muestra siempre como texto plano.
 */
export function parseFieldErrors(detalles: unknown): FieldError[] {
  const list =
    typeof detalles === "object" &&
    detalles !== null &&
    !Array.isArray(detalles)
      ? (detalles as Record<string, unknown>).fields
      : detalles;
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, MAX_FIELD_ERRORS)
    .map(toFieldError)
    .filter((item): item is FieldError => item !== null);
}

/** GET /api/health → 200 */
export interface HealthResponse {
  status: "ok";
}

/** GET /api/ready → 200 (ready) o 503 (not_ready) */
export interface ReadinessResponse {
  status: "ready" | "not_ready";
  database: "ok" | "unavailable";
}
