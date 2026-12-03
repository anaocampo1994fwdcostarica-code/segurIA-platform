import type { ReactNode } from "react";
function Badge({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "success" | "warning" | "error";
}) {
  return <span className={`ds-badge ds-badge--${tone}`}>{children}</span>;
}
export default Badge;
