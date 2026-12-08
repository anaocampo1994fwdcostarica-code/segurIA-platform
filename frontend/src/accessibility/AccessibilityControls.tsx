import type { ReactNode } from "react";

/** Interruptor accesible: el estado se indica con texto, marca ✓ y aria-pressed (no solo color). */
export function ToggleRow({
  label,
  hint,
  pressed,
  onChange,
}: {
  label: string;
  hint?: string;
  pressed: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="a11y-row">
      <button
        type="button"
        className="a11y-toggle"
        aria-pressed={pressed}
        onClick={() => onChange(!pressed)}
      >
        <span className="a11y-toggle__label">{label}</span>
        <span className="a11y-toggle__state" aria-hidden="true">
          {pressed ? "✓ Activado" : "Desactivado"}
        </span>
      </button>
      {hint && <p className="a11y-hint">{hint}</p>}
    </div>
  );
}

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
  /** Icono decorativo opcional (el nombre accesible sigue siendo la etiqueta). */
  icon?: ReactNode;
}

/** Grupo de opciones excluyentes con semántica nativa de radio y marca ✓ en la opción activa. */
export function ChoiceGroup<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
  hint,
  columns,
}: {
  legend: string;
  name: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  hint?: ReactNode;
  /** Fija el número de columnas iguales (p. ej. 2 para dos opciones simétricas). */
  columns?: number;
}) {
  return (
    <fieldset className="a11y-group">
      <legend>{legend}</legend>
      <div
        className="a11y-choices"
        style={
          columns
            ? { gridTemplateColumns: `repeat(${columns}, 1fr)` }
            : undefined
        }
      >
        {options.map((option) => (
          <label key={String(option.value)} className="a11y-choice">
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.icon}
            <span className="a11y-choice__label">{option.label}</span>
            <span className="a11y-choice__mark" aria-hidden="true">
              ✓
            </span>
          </label>
        ))}
      </div>
      {hint && <p className="a11y-hint">{hint}</p>}
    </fieldset>
  );
}
