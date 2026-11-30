import type { InputHTMLAttributes, ReactNode } from "react";
interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}
function FormField({ label, hint, error, id, ...props }: FormFieldProps) {
  const fieldId = id ?? label.toLowerCase().replaceAll(" ", "-");
  const errorId = `${fieldId}-error`;
  return (
    <div className="ds-field">
      <label htmlFor={fieldId}>{label}</label>
      <input
        id={fieldId}
        className="ds-input"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        {...props}
      />
      {hint && !error && <small className="ds-note">{hint}</small>}
      {error && (
        <small id={errorId} className="ds-error">
          {error}
        </small>
      )}
    </div>
  );
}
export default FormField;
