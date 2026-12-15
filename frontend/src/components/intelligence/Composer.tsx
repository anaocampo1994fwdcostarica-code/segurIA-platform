// Campo de escritura anclado al pie: Enter envía, Mayús+Enter inserta un salto de línea.
import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { Spinner } from "../design-system";

export const MESSAGE_MAX = 800;

export default function Composer({
  value,
  onChange,
  onSubmit,
  disabled,
  busy,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  busy: boolean;
  /** Mensaje de validación asociado al campo. */
  error?: string | null;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  // La altura sigue al contenido hasta un máximo; después el campo desplaza.
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [value]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      onSubmit();
    }
  };

  return (
    <form className="assistant-composer" onSubmit={submit} noValidate>
      <label htmlFor="ai-message" className="assistant-composer__label">
        Su mensaje
      </label>
      <div className="assistant-composer__row">
        <textarea
          ref={field}
          id="ai-message"
          className="assistant-composer__input"
          rows={1}
          maxLength={MESSAGE_MAX}
          placeholder="Escriba su consulta sobre su seguro"
          aria-describedby="ai-message-hint"
          aria-invalid={error ? true : undefined}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={keyDown}
        />
        <button
          type="submit"
          className="assistant-composer__send"
          aria-label="Enviar consulta"
          disabled={disabled || busy}
        >
          {busy ? (
            <Spinner label="Enviando" />
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          )}
        </button>
      </div>
      <small id="ai-message-hint" className="assistant-muted">
        Enter envía; Mayús+Enter agrega una línea. {value.length} de{" "}
        {MESSAGE_MAX}. No incluya datos personales.
      </small>
    </form>
  );
}
