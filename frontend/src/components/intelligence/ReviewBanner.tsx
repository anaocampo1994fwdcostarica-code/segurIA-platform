// Aviso único del informe: origen automático y confirmación opcional del titular.
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card } from "../design-system";
import type { Target } from "../../services/intelligenceService";

const HEADING_ID = "review-banner-title";

function unverifiedText(count: number, canConfirm: boolean) {
  const one = count === 1;
  const also = canConfirm
    ? one
      ? " Al confirmar, también quedará confirmada."
      : " Al confirmar, también quedarán confirmadas."
    : "";
  return one
    ? `Hay 1 cita que no pudimos verificar contra el texto. Compárela con su PDF.${also}`
    : `Hay ${count} citas que no pudimos verificar contra el texto. Compárelas con su PDF.${also}`;
}

export default function ReviewBanner({
  target,
  confirmed,
  canConfirm,
  unverified,
  simulated,
  partial,
  onConfirm,
  busy,
  disabled,
  error,
}: {
  target: Target;
  confirmed: boolean;
  canConfirm: boolean;
  unverified: number;
  simulated: boolean;
  partial: boolean;
  onConfirm: () => void;
  busy: boolean;
  disabled: boolean;
  error: string | null;
}) {
  const [pressed, setPressed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const hintId = useId();
  const justConfirmed = confirmed && pressed;

  // El botón desaparece al confirmar: el foco pasa al título para no perderse.
  useEffect(() => {
    if (justConfirmed) heading.current?.focus();
  }, [justConfirmed]);

  return (
    <Card
      {...(confirmed
        ? { "aria-labelledby": HEADING_ID }
        : { "aria-label": "Estado de su resumen" })}
      className={`review-banner${confirmed ? " review-banner--done" : ""}`}
    >
      {confirmed ? (
        <>
          <h2 id={HEADING_ID} ref={heading} tabIndex={-1}>
            <span aria-hidden="true">✓ </span>Confirmado por usted
          </h2>
          <p>
            El Asistente y los demás análisis usan estos datos. Un nuevo
            análisis pedirá confirmar otra vez.
          </p>
        </>
      ) : (
        <p className="review-banner__lead">
          Resumen generado automáticamente; verifíquelo con su póliza.
        </p>
      )}
      <p role="status" className="a11y-sr-only">
        {justConfirmed ? "Su resumen quedó confirmado por usted." : ""}
      </p>
      {simulated && (
        <p className="ds-note">
          Resultado simulado: no lo leyó un modelo de IA real. Puede faltar
          información redactada de otra forma.
        </p>
      )}
      {partial && (
        <p className="ds-note">
          No cubre todas las páginas del documento y no se presenta como
          completo.
        </p>
      )}
      {unverified > 0 && (
        <p className="review-banner__warning">
          <span aria-hidden="true">! </span>
          {unverifiedText(unverified, canConfirm)}
        </p>
      )}
      {confirmed && (
        <p>
          <Link
            to={`/asegurado/copilot?policyId=${target.policyId}&versionId=${target.versionId}`}
          >
            Preguntar a SegurIA Asistente
          </Link>
        </p>
      )}
      {canConfirm && !confirmed && (
        <div className="review-banner__confirm">
          <Button
            type="button"
            variant="secondary"
            aria-describedby={hintId}
            disabled={disabled}
            loading={busy}
            onClick={() => {
              setPressed(true);
              onConfirm();
            }}
          >
            Confirmar resumen
          </Button>
          <p id={hintId} className="ds-note">
            Es opcional. Al confirmar, el Asistente y los demás análisis usarán
            estos datos como definitivos; no se puede deshacer y un nuevo
            análisis pedirá confirmar otra vez.
          </p>
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </Card>
  );
}
