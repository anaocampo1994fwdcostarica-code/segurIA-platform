import { Link } from "react-router-dom";
import { safeInternalPath } from "../../auth/safeRedirect";
import type { AppNotification } from "../../services/notificationService";
import Icon from "../private/Icon";

/** Título del aviso: enlace solo si el backend entrega un destino interno. */
export default function NotificationTitle({
  notification: { title, href },
  onOpen,
}: {
  notification: AppNotification;
  onOpen: () => void;
}) {
  const to = safeInternalPath(href, "");
  if (!to) return <>{title}</>;
  return (
    <Link className="notification-link" to={to} onClick={onOpen}>
      {title}
      <Icon name="arrow" />
    </Link>
  );
}
