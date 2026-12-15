import { Link } from "react-router-dom";
import { Card } from "../design-system";
import { typeLabel } from "./notificationLabels";
import { formatDateTime } from "../../utils/format";
import type { AppNotification } from "../../services/notificationService";

/** Resumen del panel: solo las notificaciones sin leer que entrega el backend. */
export default function UnreadNotifications({
  notifications,
}: {
  notifications: {
    available: boolean;
    items: AppNotification[];
    reason: string;
  };
}) {
  return (
    <Card aria-labelledby="unread-title">
      <div className="phase-heading-row">
        <h2 id="unread-title">Notificaciones sin leer</h2>
        <Link to="/asegurado/notificaciones">Ver notificaciones</Link>
      </div>
      {!notifications.available ? (
        <p className="phase-muted" role="status">
          Notificaciones: {notifications.reason}
        </p>
      ) : notifications.items.length === 0 ? (
        <p className="phase-muted">No tiene notificaciones sin leer.</p>
      ) : (
        <ul className="dashboard-list notification-summary">
          {notifications.items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span className="phase-muted">
                {typeLabel(item.type)} · {formatDateTime(item.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
