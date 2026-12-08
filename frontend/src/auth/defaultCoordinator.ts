import * as authService from "../services/authService";
import {
  CHANNEL_NAME,
  createSessionCoordinator,
  type ChannelLike,
  type LockManagerLike,
  type SessionCoordinator,
} from "./sessionCoordinator";

export function createDefaultCoordinator(): SessionCoordinator {
  const locks: LockManagerLike | null =
    typeof navigator !== "undefined" && navigator.locks
      ? (navigator.locks as unknown as LockManagerLike)
      : null;
  const channel: ChannelLike | null =
    typeof BroadcastChannel !== "undefined"
      ? (new BroadcastChannel(CHANNEL_NAME) as unknown as ChannelLike)
      : null;
  return createSessionCoordinator({
    api: {
      login: (email, password) => authService.login(email, password),
      getCsrfToken: () => authService.getCsrfToken(),
      refreshSession: (csrf) => authService.refreshSession(csrf),
      logout: (csrf) => authService.logout(csrf),
      getMe: (token) => authService.getMe(token),
      deleteAccount: (token, csrf, password) =>
        authService.deleteAccount(token, csrf, password),
    },
    locks,
    channel,
  });
}
