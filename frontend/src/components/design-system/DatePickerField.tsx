import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { DayPicker } from "@daypicker/react";
import { es } from "@daypicker/react/locale";
import "@daypicker/react/style.css";

function fromIso(value?: string): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const parts = value.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined)
    return undefined;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : undefined;
}
function toIso(date?: Date) {
  return date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    : "";
}
function display(date?: Date) {
  return date
    ? `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`
    : "";
}
function fromDisplay(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return match ? fromIso(`${match[3]}-${match[2]}-${match[1]}`) : undefined;
}

export interface DatePickerFieldProps {
  label: string;
  name?: string;
  id?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
  error?: string;
  className?: string;
}

export default function DatePickerField({
  label,
  name,
  id,
  value,
  defaultValue,
  onChange,
  min,
  max,
  required,
  disabled,
  hint,
  error,
  className = "",
}: DatePickerFieldProps) {
  const generatedId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = id ?? generatedId;
  const [internalIso, setInternalIso] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const iso = value === undefined ? internalIso : value;
  const selected = fromIso(iso);
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [open]);
  useEffect(() => {
    const form = inputRef.current?.form;
    const reset = () => {
      setInternalIso(defaultValue ?? "");
      setTyped(null);
      inputRef.current?.setCustomValidity("");
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);
  function commit(date?: Date) {
    const next = toIso(date);
    if (value === undefined) setInternalIso(next);
    setTyped(null);
    if (onChange) {
      const target = { name: name ?? "", value: next } as HTMLInputElement;
      onChange({
        target,
        currentTarget: target,
      } as ChangeEvent<HTMLInputElement>);
    }
  }
  function typeDate(event: ChangeEvent<HTMLInputElement>) {
    const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
    const formatted =
      digits.length > 4
        ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
        : digits.length > 2
          ? `${digits.slice(0, 2)}/${digits.slice(2)}`
          : digits;
    setTyped(formatted);
    event.target.setCustomValidity("");
    if (!digits) commit(undefined);
    else {
      const parsed = fromDisplay(formatted);
      if (
        parsed &&
        (!min || toIso(parsed) >= min) &&
        (!max || toIso(parsed) <= max)
      )
        commit(parsed);
      else if (digits.length === 8)
        event.target.setCustomValidity("Ingrese una fecha válida.");
    }
  }
  return (
    <div className={`ds-field seguria-date ${className}`}>
      <label htmlFor={inputId}>{label}</label>
      <div className="seguria-date__control">
        <input
          ref={inputRef}
          id={inputId}
          className="ds-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/AAAA"
          value={typed ?? display(selected)}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          pattern="(?:[0-3]\d/[01]\d/\d{4})?"
          onChange={typeDate}
          onBlur={() => {
            if (typed !== null && typed && !fromDisplay(typed))
              inputRef.current?.setCustomValidity(
                "Ingrese una fecha válida en formato DD/MM/AAAA.",
              );
          }}
        />
        <input type="hidden" name={name} value={iso} />
        <button
          ref={toggleRef}
          type="button"
          className="seguria-date__toggle"
          aria-label={`Elegir fecha para ${label}`}
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen((current) => !current)}
        >
          ▦
        </button>
        {open && (
          <div className="seguria-date__popover">
            <DayPicker
              autoFocus
              captionLayout="dropdown"
              startMonth={fromIso(min) ?? new Date(1900, 0)}
              endMonth={
                fromIso(max) ?? new Date(new Date().getFullYear() + 30, 11)
              }
              mode="single"
              locale={es}
              selected={selected}
              onSelect={(date) => {
                commit(date);
                setOpen(false);
                toggleRef.current?.focus();
              }}
              disabled={[
                ...(min && fromIso(min) ? [{ before: fromIso(min)! }] : []),
                ...(max && fromIso(max) ? [{ after: fromIso(max)! }] : []),
              ]}
              defaultMonth={selected}
            />
          </div>
        )}
      </div>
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
