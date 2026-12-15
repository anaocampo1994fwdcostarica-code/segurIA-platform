import type { InputHTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import DatePickerField from "./DatePickerField";
interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
}
function FormField({ label, hint, error, id, type, ...props }: FormFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  if (type === "date") {
    return (
      <DatePickerField
        label={label}
        id={fieldId}
        hint={hint}
        error={error}
        name={props.name}
        value={typeof props.value === "string" ? props.value : undefined}
        defaultValue={
          typeof props.defaultValue === "string"
            ? props.defaultValue
            : undefined
        }
        onChange={props.onChange}
        min={typeof props.min === "string" ? props.min : undefined}
        max={typeof props.max === "string" ? props.max : undefined}
        required={props.required}
        disabled={props.disabled}
        className={props.className}
      />
    );
  }
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  return (
    <div className="ds-field">
      <label htmlFor={fieldId}>{label}</label>
      <input
        id={fieldId}
        className="ds-input"
        type={type}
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
