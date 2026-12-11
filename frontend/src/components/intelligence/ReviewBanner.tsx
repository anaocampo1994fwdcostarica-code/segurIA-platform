// Franja única de confirmación: el paso global del asegurado, separado de la comprobación
// automática de cada cita. Se explica aquí una sola vez.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card } from "../design-system";
import type { Target } from "../../services/intelligenceService";

export const REVIEW_HEADING_ID = "review-banner-title";

function QuoteMeaning() {
  return (
    <p className="ds-note">
      «Cita verificada por SegurIA contra el texto del documento» es una
      comprobación automática. No significa que el beneficio esté cubierto ni
      garantizado. «Confirmado por usted» es su propia revisión, una sola vez
      para todo el análisis.
    </p>
  );
}

function unverifiedText(count: number) {
  return count === 1
    ? "Hay 1 cita que no pudimos verificar contra el texto. Compárela con su PDF."
    : `Hay ${count} citas que no pudimos verificar contra el texto. Compárelas con su PDF.`;
}

export default function ReviewBanner({
  target,
  confirmed,
  unverified,
  reviewed,
  onReviewedChange,
  onConfirm,
  onReview,
  busy,
  disabled,
  error,
}: {
  target: Target;
  confirmed: boolean;
  unverified: number;
  reviewed: boolean;
  onReviewedChange: (value: boolean) => void;
  onConfirm: () => void;
  /** Lleva el foco al detalle de las cláusulas. */
  onReview: () => void;
  busy: boolean;
  disabled: boolean;
  error: string | null;
}) {
  const [pressed, setPressed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const justConfirmed = confirmed && pressed;

  // El botón desaparece al confirmar: el foco pasa al título para no perderse.
  useEffect(() => {
    if (justConfirmed) heading.current?.focus();
  }, [justConfirmed]);

  return (
    <Card
      aria-labelledby={REVIEW_HEADING_ID}
      className={`review-banner review-banner--${confirmed ? "done" : "pending"}`}
    >
      <h2
        id={REVIEW_HEADING_ID}
        ref={heading}
        className="review-target"
        tabIndex={-1}
      >
        <span aria-hidden="true">{confirmed ? "✓ " : ""}</span>
        {confirmed
          ? "Confirmado por usted"
          : "Falta 1 paso: revise y confirme su análisis"}
      </h2>
      <p role="status" className="a11y-sr-only">
        {justConfirmed ? "Su análisis quedó confirmado por usted." : ""}
      </p>
      <p>
        {confirmed
          ? "El Asistente y los análisis de su póliza usan lo que usted confirmó. Si vuelve a analizar con IA, el resultado nuevo requerirá una nueva confirmación."
          : "El Asistente y los análisis de su póliza solo usan lo que usted confirme. La confirmación no se puede deshacer; si más adelante vuelve a analizar con IA, el resultado nuevo requerirá una nueva confirmación."}
      </p>
      {unverified > 0 && (
        <Alert tone="warning">{unverifiedText(unverified)}</Alert>
      )}
      <QuoteMeaning />
      {confirmed ? (
        <p>
          <Link
            to={`/asegurado/copilot?policyId=${target.policyId}&versionId=${target.versionId}`}
          >
            Preguntar a SegurIA Asistente
          </Link>
        </p>
      ) : (
        <div className="ai-stack">
          <Button type="button" variant="secondary" onClick={onReview}>
            Ir al detalle para revisar
          </Button>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={disabled}
              onChange={(event) => onReviewedChange(event.target.checked)}
            />
            Revisé las cláusulas contra mi documento.
          </label>
          <Button
            type="button"
            disabled={!reviewed || disabled}
            loading={busy}
            onClick={() => {
              setPressed(true);
              onConfirm();
            }}
          >
            Confirmar cláusulas
          </Button>
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      )}
    </Card>
  );
}
