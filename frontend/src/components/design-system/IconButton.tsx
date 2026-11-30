import type { ButtonHTMLAttributes, ReactNode } from "react";
interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  label: string;
}
function IconButton({
  children,
  label,
  className = "",
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`ds-icon-button ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
export default IconButton;
