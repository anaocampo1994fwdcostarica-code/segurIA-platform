import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useAction } from "../../hooks/useAction";
import * as notifications from "../../services/notificationService";
import Icon from "./Icon";
import { formatDateTime } from "../../utils/format";
import { useNotifications } from "./notification-context";
import NotificationTitle from "../notifications/NotificationTitle";
import {
  announceNotificationsChanged,
  useOpenNotification,
} from "../notifications/notificationEvents";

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
  const resource = useNotifications();
  const action = useAction();
  const openNotification = useOpenNotification();
  const { items, unread } = resource;
  const error = resource.error || action.error;
  // Las no leídas primero, para que no queden fuera de las cinco visibles.
  const visible = [...items]
    .sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)))
    .slice(0, 5);
  function toggle() {
    setOpen(!open);
    if (open) return;
    action.setError(null);
    void resource.reload();
  }
  async function mark(id?: string) {
    await action.run(
      async (token) => {
        if (id) await notifications.markNotificationRead(token, id);
        else await notifications.markAllNotificationsRead(token);
      },
      "No pudimos actualizar las notificaciones.",
      () => announceNotificationsChanged("bell"),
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
        onClick={toggle}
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
          {error && <p role="alert">{error}</p>}
          {resource.loading ? (
            <p role="status">Cargando notificaciones…</p>
          ) : items.length === 0 ? (
            !resource.error && <p>No tiene notificaciones por ahora.</p>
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
                {visible.map((item) => (
                  <li key={item.id}>
                    <strong>
                      <NotificationTitle
                        notification={item}
                        onOpen={() => {
                          openNotification(item);
                          setOpen(false);
                          document.getElementById("contenido")?.focus();
                        }}
                      />
                    </strong>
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
