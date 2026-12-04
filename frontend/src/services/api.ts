// Cliente HTTP base (fetch nativo). Único lugar del frontend que llama a fetch.
// Centraliza URL base, JSON, tiempo límite, cancelación y formato de errores.
// - Mismo origen (proxy de Vite / proxy inverso): credentials "same-origin" para que el
//   navegador envíe la cookie HttpOnly de sesión solo a /api/auth. Nunca se leen cookies.
// - Las cabeceras de autenticación (Bearer, x-csrf-token) las aporta authService; este
//   archivo no conserva tokens ni registra cuerpos, cabeceras o respuestas.
import { API_BASE_URL, API_TIMEOUT_MS } from "../config";
import { parseFieldErrors, type FieldError } from "../types/api";

export type ApiErrorKind =
  "http" | "network" | "timeout" | "aborted" | "invalid_response";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  /** Detalles tal como llegaron del backend (sin interpretar). */
  readonly detalles: unknown;
  /** Errores por campo extraídos de forma defensiva de `detalles`. */
  readonly fieldErrors: FieldError[];
  /** Segundos de espera sugeridos por el servidor (429), si los envió. */
  readonly retryAfterSeconds: number | null;
  /** Cuerpo JSON recibido en una respuesta no exitosa (si lo hubo). */
  readonly body: unknown;

  constructor(
    kind: ApiErrorKind,
    message: string,
    options: {
      status?: number;
      code?: string;
      detalles?: unknown;
      retryAfterSeconds?: number | null;
      body?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.detalles = options.detalles ?? null;
    this.fieldErrors = parseFieldErrors(options.detalles);
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.body = options.body;
  }
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Cabeceras adicionales (Authorization, x-csrf-token). */
  headers?: Record<string, string>;
}

function isErrorBody(
  value: unknown,
): value is { error: string; message: string; detalles?: unknown } {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.error === "string" && typeof v.message === "string";
}

/** Convierte una cancelación o un tiempo límite en el ApiError correspondiente. */
function abortError(
  signal: AbortSignal | undefined,
  timeoutSignal: AbortSignal,
): ApiError | null {
  if (signal?.aborted)
    return new ApiError("aborted", "La petición fue cancelada.");
  if (timeoutSignal.aborted)
    return new ApiError("timeout", "El servidor tardó demasiado en responder.");
  return null;
}

/** Retry-After en segundos (draft-8 de express-rate-limit también envía RateLimit). */
function retryAfter(response: Response): number | null {
  const value = response.headers.get("retry-after");
  if (value === null) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function readJson(
  response: Response,
  signal: AbortSignal | undefined,
  timeoutSignal: AbortSignal,
): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!/\bjson\b/i.test(contentType)) return undefined; // application/json y variantes +json
  try {
    return await response.json();
  } catch {
    // La lectura del cuerpo también puede interrumpirse por cancelación o tiempo límite.
    throw (
      abortError(signal, timeoutSignal) ??
      new ApiError(
        "invalid_response",
        "La respuesta del servidor no es válida.",
        { status: response.status },
      )
    );
  }
}

/**
 * Realiza una petición a la API.
 * - `path` debe empezar con "/" (p. ej. "/api/health").
 * - 204 → undefined.
 * - 2xx con JSON → el cuerpo tipado como T.
 * - Cualquier otro caso → ApiError. La interfaz NO muestra `message` del servidor
 *   directamente: usa describeApiError (services/apiErrors.ts).
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!path.startsWith("/"))
    throw new Error(`apiRequest: la ruta debe empezar con "/" (${path})`);
  const {
    method = "GET",
    body,
    signal,
    timeoutMs = API_TIMEOUT_MS,
    headers = {},
  } = options;

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: combinedSignal,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw (
      abortError(signal, timeoutSignal) ??
      new ApiError("network", "No se pudo conectar con el servidor.")
    );
  }

  if (response.status === 204) return undefined as T;

  const data = await readJson(response, signal, timeoutSignal);

  if (!response.ok) {
    if (isErrorBody(data)) {
      throw new ApiError("http", data.message, {
        status: response.status,
        code: data.error,
        detalles: data.detalles,
        retryAfterSeconds: retryAfter(response),
        body: data,
      });
    }
    throw new ApiError("http", "El servidor respondió con un error.", {
      status: response.status,
      retryAfterSeconds: retryAfter(response),
      body: data,
    });
  }

  if (data === undefined) {
    throw new ApiError(
      "invalid_response",
      "La respuesta del servidor no tiene el formato esperado.",
      {
        status: response.status,
      },
    );
  }

  return data as T;
}
