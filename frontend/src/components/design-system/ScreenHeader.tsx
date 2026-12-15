import type { ReactNode } from "react";

export default function ScreenHeader({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="screen-header">
      {icon && (
        <span className="screen-header__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="screen-header__copy">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="screen-header__action">{action}</div>}
    </div>
  );
}
