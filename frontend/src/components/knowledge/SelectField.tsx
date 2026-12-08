import type { SelectHTMLAttributes } from "react";

export default function SelectField({
  id,
  label,
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  id: string;
  label: string;
  options: Array<[string, string]>;
}) {
  return (
    <div className="ds-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="ds-input" {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
