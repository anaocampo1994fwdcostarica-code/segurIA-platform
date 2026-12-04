// Piezas compartidas de las pantallas de autenticación (mismos patrones visuales que
// registro y verificación): contenedor, iconos, campo de contraseña y enlace de regreso.
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { FormField, Logo } from "../design-system";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-preview auth-functional">
      <section className="auth-preview__content">{children}</section>
    </main>
  );
}

export function AuthBrand() {
  return (
    <div className="auth-card__brand">
      <Logo />
    </div>
  );
}

export function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="auth-back-icon"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path d="M19 12H5m6-6-6 6 6 6" />
    </svg>
  );
}

export function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="auth-eye-icon"
      viewBox="0 0 24 24"
      fill="none"
    >
      {hidden ? (
        <path
          d="M3 3l18 18M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.8 4.2 9.7 7-.3.8-1.1 2.3-2.6 3.8M6.2 6.2C4.5 7.4 3.4 9 2.3 12c.6 1.6 2.5 4.4 6.1 6.1"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      ) : (
        <>
          <path
            d="M2.3 12C3.2 9.2 6.8 5 12 5s8.8 4.2 9.7 7c-.9 2.8-4.5 7-9.7 7s-8.8-4.2-9.7-7Z"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
          <circle
            cx="12"
            cy="12"
            r="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </>
      )}
    </svg>
  );
}

export function StatusIcon({
  kind,
}: {
  kind: "success" | "error" | "mail" | "lock";
}) {
  return (
    <div
      className={`auth-status-icon auth-status-icon--${kind === "lock" ? "mail" : kind}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none">
        {kind === "mail" && (
          <>
            <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
            <path d="m4.5 7 7.5 6 7.5-6" />
          </>
        )}
        {kind === "lock" && (
          <>
            <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
            <path d="M8.5 10.5v-2a3.5 3.5 0 0 1 7 0v2" />
          </>
        )}
        {kind === "error" && <path d="M12 5.5v7M12 16.5v.1" />}
        {kind === "success" && <path d="m6.5 12.5 3.4 3.4 7.6-7.6" />}
      </svg>
    </div>
  );
}

export function BackLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link className="auth-link auth-home-link" to={to}>
      <ArrowIcon />
      {children}
    </Link>
  );
}

/** Campo de contraseña con control accesible para mostrar u ocultar (no altera el valor). */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  error,
  hint,
  disabled,
  toggleNoun = "contraseña",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  disabled?: boolean;
  /** Texto del control de visibilidad ("contraseña", "confirmación"). */
  toggleNoun?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-password-field auth-password-field--single">
      <FormField
        id={id}
        label={label}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        error={error}
        hint={hint}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        className="auth-inline-button"
        type="button"
        aria-label={`${visible ? "Ocultar" : "Mostrar"} ${toggleNoun}`}
        aria-controls={id}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        <EyeIcon hidden={visible} />
      </button>
    </div>
  );
}
