// Qué accesos muestra la cabecera pública según la sesión. Nunca muestra a la vez los de
// visitante y los de una sesión, tampoco mientras se restaura.
import { useEffect } from "react";
import { useOptionalAuth } from "../../auth/useAuth";
import { readSessionHint } from "../../auth/sessionHint";
import { roleHome } from "../../auth/roleHome";

export type PublicSession =
  | { kind: "guest" }
  | { kind: "checking" }
  /** Hay indicio de sesión pero el servicio no pudo confirmarla. */
  | { kind: "unconfirmed" }
  | { kind: "member"; dashboardPath: string };

export function usePublicSession(): PublicSession {
  const auth = useOptionalAuth();
  const status = auth?.status;
  const restore = auth?.restore;
  const checking = status === "initializing" && readSessionHint();

  // Solo con indicio: una visita anónima no llama al servidor.
  useEffect(() => {
    if (checking) void restore?.();
  }, [checking, restore]);

  if (status === "authenticated" && auth?.user)
    return { kind: "member", dashboardPath: roleHome(auth.user.role) };
  if (checking) return { kind: "checking" };
  if (status === "unavailable") return { kind: "unconfirmed" };
  return { kind: "guest" };
}
