// Acción destructiva en dos pasos. El foco pasa a "Cancelar" y vuelve al botón original.
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../design-system";

export default function ConfirmButton({
  label,
  ariaLabel,
  question,
  confirmLabel,
  busy,
  onConfirm,
}: {
  label: string;
  ariaLabel?: string;
  question: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const toggled = useRef(false);
  const questionId = useId();

  useEffect(() => {
    // Solo tras una acción del usuario: no robar el foco al montar.
    if (toggled.current) container.current?.querySelector("button")?.focus();
  }, [asking]);

  const toggle = (value: boolean) => {
    toggled.current = true;
    setAsking(value);
  };

  return (
    <div ref={container}>
      {asking ? (
        <div role="group" aria-labelledby={questionId}>
          <p id={questionId}>{question}</p>
          <div className="insurance-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => toggle(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={ariaLabel}
          disabled={busy}
          onClick={() => toggle(true)}
        >
          {label}
        </Button>
      )}
    </div>
  );
}
