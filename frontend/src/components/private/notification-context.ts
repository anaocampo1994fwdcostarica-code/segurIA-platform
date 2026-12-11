import { createContext, useContext } from "react";
import type { AppNotification } from "../../services/notificationService";

export type NotificationState = {
  items: AppNotification[];
  unread: number;
  error: string | null;
  loading: boolean;
  reload: () => Promise<unknown>;
};

export const NotificationsContext = createContext<NotificationState | null>(
  null,
);

export function useNotifications() {
  const state = useContext(NotificationsContext);
  if (!state) throw new Error("NotificationsProvider is required");
  return state;
}
