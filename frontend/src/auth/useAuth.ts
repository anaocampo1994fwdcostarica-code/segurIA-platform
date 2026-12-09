import { createContext, useContext } from "react";
import type { AuthState, SessionCoordinator } from "./sessionCoordinator";

export interface AuthContextValue extends AuthState {
  login: SessionCoordinator["login"];
  logout: SessionCoordinator["logout"];
  retryLogout: SessionCoordinator["retryLogout"];
  restore: SessionCoordinator["restore"];
  authorized: SessionCoordinator["authorized"];
  fetchIdentity: SessionCoordinator["fetchIdentity"];
  deleteAccount: SessionCoordinator["deleteAccount"];
  clearLocalState: SessionCoordinator["clearLocalState"];
  updateUserName: SessionCoordinator["updateUserName"];
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const value = useOptionalAuth();
  if (!value) throw new Error("useAuth debe usarse dentro de <AuthProvider>.");
  return value;
}
