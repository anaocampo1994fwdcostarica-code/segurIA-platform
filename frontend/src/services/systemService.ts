// Endpoints técnicos de diagnóstico del backend.
import { ApiError, apiRequest } from "./api";
import type { HealthResponse, ReadinessResponse } from "../types/api";

function isReadinessResponse(value: unknown): value is ReadinessResponse {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    (v.status === "ready" || v.status === "not_ready") &&
    (v.database === "ok" || v.database === "unavailable")
  );
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>("/api/health", { signal });
  if (
    typeof data !== "object" ||
    data === null ||
    (data as Record<string, unknown>).status !== "ok"
  ) {
    throw new ApiError("invalid_response", "Respuesta de salud inesperada.");
  }
  return data as HealthResponse;
}

/** 200 → ready. 503 con el cuerpo esperado → not_ready (no es un fallo del cliente). */
export async function getReadiness(
  signal?: AbortSignal,
): Promise<ReadinessResponse> {
  try {
    const data = await apiRequest<unknown>("/api/ready", { signal });
    if (!isReadinessResponse(data))
      throw new ApiError(
        "invalid_response",
        "Respuesta de disponibilidad inesperada.",
      );
    return data;
  } catch (err) {
    if (
      err instanceof ApiError &&
      err.status === 503 &&
      isReadinessResponse(err.body)
    ) {
      return err.body;
    }
    throw err;
  }
}
