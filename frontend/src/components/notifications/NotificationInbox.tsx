import { useState } from "react";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import {
  listNotifications,
  markNotificationRead,
  type AppNotification,
} from "../../services/notificationService";
import { Alert, Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import { notificationTitleId } from "./notificationLabels";
import NotificationItem from "./NotificationItem";

const LIST_LIMIT = 50;

export default function NotificationInbox() {
  const resource = useResource(
    listNotifications,
    "No pudimos cargar sus notificaciones.",
  );
  const action = useAction();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const notifications = resource.data?.notifications;
  const unread = notifications?.filter((item) => !item.readAt).length ?? 0;

  async function markRead(target: AppNotification) {
    if (action.busy || !notifications) return;
    setPendingId(target.id);
    setAnnouncement("");
    await action.run(
      (token) => markNotificationRead(token, target.id),
      "No se pudo marcar la notificación como leída.",
      ({ notification }) => {
        resource.setData({
          notifications: notifications.map((item) =>
            item.id === notification.id ? notification : item,
          ),
        });
        document.getElementById(notificationTitleId(target.id))?.focus();
        setAnnouncement("Notificación marcada como leída.");
      },
    );
    setPendingId(null);
  }

  return (
    <Card aria-labelledby="inbox-title">
      <div className="phase-heading-row">
        <h2 id="inbox-title">Bandeja</h2>
        {notifications && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-disabled={action.busy}
            onClick={() => {
              // Recargar mientras se guarda perdería avisos nuevos.
              if (action.busy) return;
              setAnnouncement("");
              void resource.reload();
            }}
          >
            Actualizar
          </Button>
        )}
      </div>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      <p className="phase-muted" role="status">
        {announcement}
      </p>
      {!notifications ? (
        <LoadState
          error={resource.error}
          label="Cargando notificaciones"
          onRetry={() => void resource.reload()}
        />
      ) : (
        <>
          {resource.error && <Alert tone="error">{resource.error}</Alert>}
          {notifications.length === 0 ? (
            <p className="phase-muted">No tiene notificaciones por ahora.</p>
          ) : (
            <>
              <p>
                Sin leer: <strong>{unread}</strong> de {notifications.length}
              </p>
              <ul className="notification-list">
                {notifications.map((item) => (
                  <NotificationItem
                    key={item.id}
                    notification={item}
                    pending={pendingId === item.id}
                    busy={action.busy}
                    onMarkRead={(target) => void markRead(target)}
                  />
                ))}
              </ul>
              {notifications.length >= LIST_LIMIT && (
                <p className="phase-muted">
                  Se muestran las {LIST_LIMIT} notificaciones más recientes.
                </p>
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}
