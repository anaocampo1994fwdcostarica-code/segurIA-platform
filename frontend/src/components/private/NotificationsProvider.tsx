import type { ReactNode } from "react";
import { useResource } from "../../hooks/useResource";
import * as notifications from "../../services/notificationService";
import { useNotificationsChanged } from "../notifications/notificationEvents";
import { NotificationsContext } from "./notification-context";

export function NotificationsProvider({
  children,
  enabled,
}: {
  children: ReactNode;
  enabled: boolean;
}) {
  const resource = useResource(
    enabled ? notifications.listNotifications : null,
    "No pudimos consultar las notificaciones.",
  );
  const items = resource.data?.notifications ?? [];
  const reload = resource.reload;
  useNotificationsChanged(reload);

  return (
    <NotificationsContext.Provider
      value={{
        items,
        unread: items.filter((item) => !item.readAt).length,
        error: resource.error,
        loading: enabled && !resource.data && !resource.error,
        reload,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}
