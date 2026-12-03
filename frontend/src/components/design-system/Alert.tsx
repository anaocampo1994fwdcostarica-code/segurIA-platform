import type { ReactNode } from "react";
function Alert({
  children,
  tone = "info",
  title,
}: {
  children: ReactNode;
  tone?: "info" | "success" | "warning" | "error";
  title?: string;
}) {
  return (
    <div
      className={`ds-alert ds-alert--${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {title && <strong>{title}</strong>}
      <span>{children}</span>
    </div>
  );
}
export default Alert;
