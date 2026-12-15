import type { ReactNode } from "react";
import Icon, { type IconName } from "../private/Icon";

/** Estado vacío: qué falta y, si procede, el siguiente paso. */
export default function EmptyState({
  icon,
  message,
  children,
}: {
  icon: IconName;
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="icon-badge">
        <Icon name={icon} />
      </span>
      <p>{message}</p>
      {children}
    </div>
  );
}
