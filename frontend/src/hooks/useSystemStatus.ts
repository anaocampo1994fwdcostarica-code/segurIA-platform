// Consulta /api/health y /api/ready y resume el estado para la página de diagnóstico.
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../services/api";
import { getHealth, getReadiness } from "../services/systemService";

export type SystemStatus =
  | { state: "loading" }
  | { state: "ready" } // backend y base de datos disponibles
  | { state: "database_unavailable" } // backend responde, PostgreSQL no
  | { state: "backend_unavailable" } // no hay conexión con el backend
  | { state: "unexpected_error" };

function toStatus(err: unknown): SystemStatus {
  if (
    err instanceof ApiError &&
    (err.kind === "network" || err.kind === "timeout")
  ) {
    return { state: "backend_unavailable" };
  }
  // Con el proxy de Vite, un backend apagado responde 502/503/504 sin el formato de la API.
  if (
    err instanceof ApiError &&
    err.kind === "http" &&
    err.code === null &&
    (err.status ?? 0) >= 500
  ) {
    return { state: "backend_unavailable" };
  }
  return { state: "unexpected_error" };
}

export function useSystemStatus() {
  const [status, setStatus] = useState<SystemStatus>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    (async () => {
      try {
        await getHealth(signal);
        const readiness = await getReadiness(signal);
        if (signal.aborted) return; // ejecución obsoleta (desmontaje, StrictMode o reintento)
        setStatus({
          state:
            readiness.status === "ready" ? "ready" : "database_unavailable",
        });
      } catch (err) {
        if (signal.aborted) return; // nunca pisar el estado de la ejecución vigente
        setStatus(toStatus(err));
      }
    })();

    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setStatus({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return { status, retry };
}
