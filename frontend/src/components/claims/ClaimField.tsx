import {
  useId,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

interface Shared {
  label: string;
  hint?: ReactNode;
  error?: string;
}

function describe(id: string, hint: ReactNode, error?: string) {
  return {
    hintId: `${id}-hint`,
    errorId: `${id}-error`,
    describedBy: error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  };
}

/** Lista desplegable con etiqueta, ayuda y error, con el aspecto de los campos del sistema. */
export function SelectField({
  label,
  hint,
  error,
  children,
  className = "",
  ...props
}: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  const { hintId, errorId, describedBy } = describe(id, hint, error);
  return (
    <div className={`ds-field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="ds-input claims-select"
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        {...props}
      >
        {children}
      </select>
      {hint && !error && (
        <small id={hintId} className="ds-note">
          {hint}
        </small>
      )}
      {error && (
        <small id={errorId} className="ds-error">
          {error}
        </small>
      )}
    </div>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  className = "",
  ...props
}: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const { hintId, errorId, describedBy } = describe(id, hint, error);
  return (
    <div className={`ds-field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="ds-input claims-textarea"
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        {...props}
      />
      {hint && !error && (
        <small id={hintId} className="ds-note">
          {hint}
        </small>
      )}
      {error && (
        <small id={errorId} className="ds-error">
          {error}
        </small>
      )}
    </div>
  );
}
