// Carga protegida de un recurso: carga, error, reintento y descarte de respuestas viejas.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/useAuth";
import { StaleSessionError } from "../auth/sessionCoordinator";
import { describeAiError } from "../services/aiErrors";

type Operation<T> = (token: string) => Promise<T>;
interface State<T> {
  owner: Operation<T> | null;
  data: T | null;
  error: string | null;
}

/**
 * `operation` debe ser estable (función de módulo o `useCallback`): al cambiar, se descartan
 * los datos anteriores y se vuelve a consultar. Con `null` no se consulta nada.
 */
export function useResource<T>(
  operation: Operation<T> | null,
  fallback: string,
) {
  const { authorized } = useAuth();
  const [state, setState] = useState<State<T>>({
    owner: null,
    data: null,
    error: null,
  });
  const sequence = useRef(0);

  /** Devuelve los datos recibidos, o `null` si falló o la respuesta ya no es vigente. */
  const reload = useCallback(async (): Promise<T | null> => {
    if (!operation) return null;
    const current = (sequence.current += 1);
    setState((previous) => ({ ...previous, error: null }));
    try {
      const data = await authorized(operation);
      if (current !== sequence.current) return null;
      setState({ owner: operation, data, error: null });
      return data;
    } catch (error) {
      if (current !== sequence.current || error instanceof StaleSessionError)
        return null;
      setState((previous) => ({
        owner: operation,
        data: previous.owner === operation ? previous.data : null,
        error: describeAiError(error, fallback),
      }));
      return null;
    }
  }, [authorized, operation, fallback]);

  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);

  const setData = useCallback(
    (data: T) => {
      sequence.current += 1;
      setState({ owner: operation, data, error: null });
    },
    [operation],
  );

  const current = operation !== null && state.owner === operation;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    reload,
    setData,
  };
}
