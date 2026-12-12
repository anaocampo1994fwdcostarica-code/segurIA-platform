// Lo que debe verse arriba: análisis en curso, sin iniciar o fallido.
import { Link } from "react-router-dom";
import { Alert, Button, Card, Spinner } from "../design-system";
import { AI_ERROR_MESSAGES } from "../../services/aiErrors";
import type { Analysis } from "../../services/intelligenceService";

export default function AnalysisStatus({
  data,
  policyId,
  hasResult,
  analyzing,
  pollingStopped,
  canRun,
  disabled,
  onStart,
  errors,
}: {
  data: Analysis;
  policyId: string;
  hasResult: boolean;
  /** Hay una solicitud de análisis en curso desde esta pantalla. */
  analyzing: boolean;
  pollingStopped: boolean;
  canRun: boolean;
  disabled: boolean;
  onStart: () => void;
  errors: Array<string | null>;
}) {
  const { status, errorCode, attemptsExhausted, attemptsLimit } = data;
  const working = analyzing || status === "processing";
  const startable = status === "not_started" || status === "failed";

  return (
    <>
      <div role="status" className="analysis-live">
        {working && (
          <Card aria-labelledby="analysis-working-title">
            <div className="ai-loading">
              <Spinner label="Analizando" />
              <h2 id="analysis-working-title">Analizando su póliza…</h2>
            </div>
            <p className="ds-note">
              {pollingStopped
                ? "Está tardando más de lo habitual. Consulte el estado más tarde, al final de esta página."
                : "El resumen aparecerá en esta pantalla al terminar."}
            </p>
          </Card>
        )}
      </div>

      {status === "failed" && !analyzing && (
        <Alert tone="error">
          {AI_ERROR_MESSAGES[errorCode ?? ""] ??
            "El análisis no se pudo completar."}
        </Alert>
      )}
      {status !== "failed" && errorCode && !analyzing && (
        <Alert tone="warning">
          El último análisis nuevo no se completó:{" "}
          {AI_ERROR_MESSAGES[errorCode] ?? "error del análisis."}
          {hasResult && " Se conserva el resultado anterior."}
        </Alert>
      )}
      {errors.map(
        (message, index) =>
          message && (
            <Alert key={index} tone="error">
              {message}
            </Alert>
          ),
      )}

      {startable && !analyzing && !attemptsExhausted && (
        <Card aria-labelledby="analysis-start-title">
          <h2 id="analysis-start-title">
            {status === "failed"
              ? "Todavía no tenemos su resumen"
              : "Obtenga el resumen de su póliza"}
          </h2>
          <p>
            SegurIA leerá su documento y le mostrará sus beneficios, montos y
            condiciones, con la cita y la página de cada dato.
          </p>
          <Button
            type="button"
            disabled={!canRun || disabled}
            onClick={onStart}
          >
            {status === "failed" ? "Reintentar análisis" : "Analizar póliza"}
          </Button>
          {!canRun && (
            <p className="ds-note">
              Para analizar se requiere su autorización y que la IA esté
              habilitada.
            </p>
          )}
        </Card>
      )}

      {attemptsExhausted && !hasResult && !working && (
        <Alert tone="warning">
          Se alcanzó el máximo de {attemptsLimit} intentos de análisis automático
          para este documento. Este límite no omite secciones: bloquea nuevos
          intentos con IA. Puede consultar el resultado anterior o cargar una
          nueva versión desde el{" "}
          <Link to={`/asegurado/polizas/${policyId}`}>
            detalle de la póliza
          </Link>
          . La lectura automática del PDF no consume esos intentos.
        </Alert>
      )}
    </>
  );
}
