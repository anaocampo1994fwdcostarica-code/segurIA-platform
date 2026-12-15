import { useRef, useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";

/** Una acción de escritura a la vez: bloquea el doble envío y traduce el error del servidor. */
export function useClaimMutation() {
  const { authorized } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  /** Devuelve el resultado, o `null` si falló o ya había otra acción en curso. */
  async function run<T>(
    action: (token: string) => Promise<T>,
    fallback: string,
    describe?: (cause: unknown) => string | undefined,
  ): Promise<T | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      return await authorized(action, { safeToRepeat: false });
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describe?.(cause) ?? describeApiError(cause, fallback));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
