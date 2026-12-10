// Privacidad: la lectura en voz alta no continúa con el contenido de una pantalla que ya se
// abandonó. Se detiene al cambiar de ruta y al dejar de estar autenticado.
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useOptionalAuth } from "../auth/useAuth";
import { useOptionalAccessibility } from "./useAccessibility";

export default function StopSpeechOnLeave() {
  const { pathname } = useLocation();
  const stop = useOptionalAccessibility()?.speech.stop;
  const authenticated = useOptionalAuth()?.status === "authenticated";
  const wasAuthenticated = useRef(authenticated);

  useEffect(() => {
    stop?.();
  }, [pathname, stop]);

  useEffect(() => {
    if (wasAuthenticated.current && !authenticated) stop?.();
    wasAuthenticated.current = authenticated;
  }, [authenticated, stop]);

  return null;
}
