import type { InputHTMLAttributes, ReactNode } from "react";
interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}
function FormField({ label, hint, error, id, ...props }: FormFieldProps) {
  const fieldId = id ?? label.toLowerCase().replaceAll(" ", "-");
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  return (
    <div className="ds-field">
      <label htmlFor={fieldId}>{label}</label>
      <input
        id={fieldId}
        className="ds-input"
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
export default FormField;
