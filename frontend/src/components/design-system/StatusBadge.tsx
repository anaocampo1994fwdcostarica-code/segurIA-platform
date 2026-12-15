import type { ReactNode } from "react";

export type StatusTone = "info" | "success" | "warning" | "error";

export default function StatusBadge({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: StatusTone;
}) {
  return (
    <span className={`status-badge status-badge--${tone}`}>
      <span className="status-badge__dot" aria-hidden="true" />
      {children}
    </span>
  );
}
