// Contexto de autenticación. La lógica vive en sessionCoordinator (sin React);
// este archivo solo la expone a los componentes y sincroniza el estado.
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createDefaultCoordinator } from "./defaultCoordinator";
import { writeSessionHint } from "./sessionHint";
import { AuthContext, type AuthContextValue } from "./useAuth";
import type { SessionCoordinator } from "./sessionCoordinator";

export function AuthProvider({
  children,
  coordinator: injected,
}: {
  children: ReactNode;
  /** Solo para pruebas. */
  coordinator?: SessionCoordinator;
}) {
  const [coordinator] = useState(() => injected ?? createDefaultCoordinator());
  const state = useSyncExternalStore(
    coordinator.subscribe,
    coordinator.getState,
    coordinator.getState,
  );
  // "initializing" y "unavailable" no confirman ni niegan: el indicio se conserva.
  useEffect(() => {
    if (state.status === "authenticated") writeSessionHint(true);
    else if (state.status === "unauthenticated" || state.status === "uncertain")
      writeSessionHint(false);
  }, [state.status]);
  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      login: coordinator.login,
      logout: coordinator.logout,
      retryLogout: coordinator.retryLogout,
      restore: coordinator.restore,
      authorized: coordinator.authorized,
      fetchIdentity: coordinator.fetchIdentity,
      deleteAccount: coordinator.deleteAccount,
      clearLocalState: coordinator.clearLocalState,
      updateUserName: coordinator.updateUserName,
    }),
    [state, coordinator],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
