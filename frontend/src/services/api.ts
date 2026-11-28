// Cliente HTTP base (fetch nativo). Único lugar del frontend que llama a fetch.
// Centraliza URL base, JSON, tiempo límite, cancelación y formato de errores.
// Todavía no envía tokens: la autenticación llega en una tarea posterior.
import { API_BASE_URL, API_TIMEOUT_MS } from "../config";
import type { ApiErrorBody } from "../types/api";

export type ApiErrorKind =
  "http" | "network" | "timeout" | "aborted" | "invalid_response";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  readonly detalles: ApiErrorBody["detalles"] | null;
  /** Cuerpo JSON recibido en una respuesta no exitosa (si lo hubo). */
  readonly body: unknown;

  constructor(
    kind: ApiErrorKind,
    message: string,
    options: {
      status?: number;
      code?: string;
      detalles?: ApiErrorBody["detalles"];
      body?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.detalles = options.detalles ?? null;
    this.body = options.body;
  }
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function isDetalles(
  value: unknown,
): value is NonNullable<ApiErrorBody["detalles"]> {
  return (
    Array.isArray(value) &&
    value.every(
      (d) =>
        typeof d === "object" &&
        d !== null &&
        typeof (d as Record<string, unknown>).campo === "string" &&
        typeof (d as Record<string, unknown>).mensaje === "string",
    )
  );
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.error === "string" &&
    typeof v.message === "string" &&
    (v.detalles === undefined || isDetalles(v.detalles))
  );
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
 * - Cualquier otro caso → ApiError. `message` puede venir del backend (texto pensado
 *   para el usuario, con el formato { error, message }); la interfaz decide si lo muestra.
 * - `body` se envía siempre como JSON (la carga de archivos se agregará en su tarea).
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!path.startsWith("/"))
    throw new Error(`apiRequest: la ruta debe empezar con "/" (${path})`);
  const { method = "GET", body, signal, timeoutMs = API_TIMEOUT_MS } = options;

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: combinedSignal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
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
    if (isApiErrorBody(data)) {
      throw new ApiError("http", data.message, {
        status: response.status,
        code: data.error,
        detalles: data.detalles,
        body: data,
      });
    }
    throw new ApiError("http", "El servidor respondió con un error.", {
      status: response.status,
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
