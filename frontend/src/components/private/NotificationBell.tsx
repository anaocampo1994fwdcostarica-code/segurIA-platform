import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useResource } from "../../hooks/useResource";
import { useAction } from "../../hooks/useAction";
import * as notifications from "../../services/notificationService";
import Icon from "./Icon";
import { formatDateTime } from "../../utils/format";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const resource = useResource(
    notifications.listNotifications,
    "No pudimos consultar las notificaciones.",
  );
  const action = useAction();
  const reload = useRef(resource.reload);
  useEffect(() => {
    reload.current = resource.reload;
  });
  useEffect(() => {
    const refresh = () => void reload.current();
    window.addEventListener("seguria-notifications-changed", refresh);
    return () =>
      window.removeEventListener("seguria-notifications-changed", refresh);
  }, []);
  const items = resource.data?.notifications ?? [];
  const unread = items.filter((item) => !item.readAt).length;
  async function mark(id?: string) {
    await action.run(
      async (token) => {
        if (id) await notifications.markNotificationRead(token, id);
        else await notifications.markAllNotificationsRead(token);
      },
      "No pudimos actualizar las notificaciones.",
      () => void resource.reload(),
    );
  }
  return (
    <div
      ref={containerRef}
      className="notification-bell"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="private-header__menu"
        aria-label={`Notificaciones${unread ? `: ${unread} sin leer` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className="notification-bell__count">{unread}</span>
        )}
      </button>
      {open && (
        <section
          className="notification-bell__panel"
          aria-label="Notificaciones recientes"
        >
          <h2>Sus notificaciones</h2>
          {(resource.error || action.error) && (
            <p role="alert">{resource.error || action.error}</p>
          )}
          {!resource.data && !resource.error ? (
            <p role="status">Cargando notificaciones…</p>
          ) : items.length === 0 ? (
            <p>No tiene notificaciones por ahora.</p>
          ) : (
            <>
              <button
                type="button"
                disabled={!unread || action.busy}
                onClick={() => void mark()}
              >
                Marcar todas como leídas
              </button>
              <ul>
                {items.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                    <time dateTime={item.createdAt}>
                      {formatDateTime(item.createdAt)}
                    </time>
                    <span>{item.readAt ? "Leída" : "Sin leer"}</span>
                    {!item.readAt && (
                      <button
                        type="button"
                        disabled={action.busy}
                        onClick={() => void mark(item.id)}
                      >
                        Marcar como leída
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link to="/asegurado/notificaciones" onClick={() => setOpen(false)}>
            Ver todas las notificaciones
          </Link>
        </section>
      )}
    </div>
  );
}
