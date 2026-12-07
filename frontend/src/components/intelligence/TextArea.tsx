import type { TextareaHTMLAttributes } from "react";

export default function TextArea({
  id,
  label,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  id: string;
  label: string;
  hint: string;
}) {
  return (
    <div className="ds-field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="ds-input ai-textarea"
        aria-describedby={`${id}-hint`}
        rows={3}
        {...props}
      />
      <small id={`${id}-hint`} className="ds-note">
        {hint}
      </small>
    </div>
  );
}
