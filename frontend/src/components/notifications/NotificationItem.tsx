import type { AppNotification } from "../../services/notificationService";
import { Badge, Button } from "../design-system";
import NotificationTitle from "./NotificationTitle";
import {
  describeEmailDelivery,
  notificationTitleId,
  typeLabel,
} from "./notificationLabels";
import { formatDateTime } from "../../utils/format";
import { findAgent, NOTIFICATION_AGENT } from "../agents/catalog";

/** El estado leída/sin leer se comunica con texto, borde y peso, no solo con color. */
export default function NotificationItem({
  notification,
  pending,
  busy,
  onMarkRead,
  onOpen,
}: {
  notification: AppNotification;
  pending: boolean;
  busy: boolean;
  onMarkRead: (notification: AppNotification) => void;
  onOpen: (notification: AppNotification) => void;
}) {
  const { id, type, body, readAt, createdAt, emailDelivery } = notification;
  const titleId = notificationTitleId(id);
  const dateId = `notification-${id}-date`;
  const agent = findAgent(NOTIFICATION_AGENT[type]);
  return (
    <li
      className={`notification-item${readAt ? "" : " notification-item--unread"}`}
    >
      <div className="phase-heading-row">
        <Badge tone={readAt ? "info" : "warning"}>
          {readAt ? "Leída" : "Sin leer"}
        </Badge>
        <small className="phase-muted">{typeLabel(type)}</small>
      </div>
      {/* Recibe el foco al marcar como leída, porque el botón desaparece. */}
      <h3 id={titleId} tabIndex={-1}>
        <NotificationTitle
          notification={notification}
          onOpen={() => onOpen(notification)}
        />
      </h3>
      {agent && (
        <div className="notification-agent-name">
          <span>{agent.title}</span>
          <small>Agente: {agent.name}</small>
        </div>
      )}
      <p>{body}</p>
      <small className="phase-muted" id={dateId}>
        <time dateTime={createdAt}>{formatDateTime(createdAt)}</time>
      </small>
      {emailDelivery && (
        <small className="phase-muted">
          Correo: {describeEmailDelivery(emailDelivery)}
          {emailDelivery.updatedAt && (
            <>
              {" · "}
              <time dateTime={emailDelivery.updatedAt}>
                {formatDateTime(emailDelivery.updatedAt)}
              </time>
            </>
          )}
        </small>
      )}
      {!readAt && (
        // aria-disabled (y no disabled) para no perder el foco mientras se guarda.
        <Button
          type="button"
          variant="secondary"
          aria-disabled={busy}
          aria-describedby={`${titleId} ${dateId}`}
          onClick={() => onMarkRead(notification)}
        >
          {pending ? "Marcando…" : "Marcar como leída"}
        </Button>
      )}
    </li>
  );
}
