import type { ReactNode } from "react";
import type { StatusTone } from "./StatusBadge";

export default function Notice({
  children,
  tone = "info",
  title,
}: {
  children: ReactNode;
  tone?: StatusTone;
  title?: string;
}) {
  return (
    <div
      className={`screen-notice screen-notice--${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <span className="screen-notice__marker" aria-hidden="true" />
      <div className="screen-notice__content">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}
