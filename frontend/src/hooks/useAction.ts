// Escrituras y consultas de IA: nunca se repiten automáticamente ni se envían dos veces.
import { useContext, useRef, useState } from "react";
import { useAuth } from "../auth/useAuth";
import { StaleSessionError } from "../auth/sessionCoordinator";
import { ApiError } from "../services/api";
import { describeAiError } from "../services/aiErrors";
import { ConsentRecheckContext } from "../components/intelligence/consentContext";

export function useAction() {
  const { authorized } = useAuth();
  const recheckConsent = useContext(ConsentRecheckContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  /** Devuelve `true` si la operación terminó bien. */
  async function run<T>(
    operation: (token: string) => Promise<T>,
    fallback: string,
    onSuccess?: (result: T) => void,
  ): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await authorized(operation, { safeToRepeat: false });
      onSuccess?.(result);
      return true;
    } catch (caught) {
      if (caught instanceof StaleSessionError) return false;
      setError(describeAiError(caught, fallback));
      if (caught instanceof ApiError && caught.code === "AI_CONSENT_REQUIRED")
        recheckConsent();
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { run, busy, error, setError };
}
