// Estado, resumen, cláusulas y confirmación del análisis de una versión de póliza.
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { AI_ERROR_MESSAGES } from "../../services/aiErrors";
import * as ai from "../../services/intelligenceService";
import AnalysisOrigin from "./AnalysisOrigin";
import ClauseList from "./ClauseList";
import ConfirmButton from "./ConfirmButton";
import KeyPolicyData from "./KeyPolicyData";
import LoadState from "./LoadState";
import CostEstimate from "../insights/CostEstimate";
import PolicyInsights from "../insights/PolicyInsights";

const MAX_ATTEMPTS = 3;
const STATUS = {
  not_started: { label: "Sin analizar", tone: "info" },
  processing: { label: "En proceso", tone: "info" },
  needs_review: { label: "Pendiente de su revisión", tone: "warning" },
  succeeded: { label: "Confirmado", tone: "success" },
  failed: { label: "No se completó", tone: "error" },
} as const;

const clock = new Intl.DateTimeFormat("es-CR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const snapshot = (a: ai.Analysis) =>
  [
    a.status,
    a.attempts,
    a.errorCode,
    a.analyzedAt,
    a.clauses.length,
    a.clauses.filter((c) => c.confirmed).length,
  ].join("|");

export default function AnalysisView({
  target,
  mode,
  canRun,
}: {
  target: ai.Target;
  mode?: ai.AiMode;
  canRun: boolean;
}) {
  const { policyId, versionId } = target;
  const load = useCallback(
    (token: string) => ai.getAnalysis(token, { policyId, versionId }),
    [policyId, versionId],
  );
  const analysis = useResource(load, "No pudimos cargar el análisis.");
  const analyze = useAction();
  const confirm = useAction();
  const [reviewed, setReviewed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState("");
  const data = analysis.data;

  if (!data)
    return (
      <LoadState
        error={analysis.error}
        label="Cargando el análisis"
        onRetry={() => void analysis.reload()}
      />
    );

  /** Solo lectura (GET): nunca ejecuta un análisis ni consume IA. */
  async function checkStatus() {
    if (checking || !data) return;
    setChecking(true);
    setCheckNote("");
    const before = snapshot(data);
    const fresh = await analysis.reload();
    setChecking(false);
    if (!fresh) {
      setCheckNote("No se pudo consultar el estado; se conserva lo mostrado.");
      return;
    }
    const time = clock.format(new Date());
    if (snapshot(fresh) !== before)
      setCheckNote(`Estado actualizado a las ${time}.`);
    else if (fresh.status === "succeeded")
      setCheckNote(
        `El análisis está actualizado; no hay cambios (consultado a las ${time}).`,
      );
    else setCheckNote(`Estado actualizado a las ${time}. No hay cambios.`);
  }

  async function start() {
    confirm.setError(null);
    setReviewed(false);
    setCheckNote("");
    const ok = await analyze.run(
      (token) =>
        ai.analyzePolicy(
          token,
          target,
          data?.status === "needs_review" || data?.status === "succeeded",
        ),
      "No pudimos analizar la póliza.",
      analysis.setData,
    );
    // Las cláusulas pueden haber cambiado: la revisión se pide de nuevo.
    setReviewed(false);
    // Un fallo cambia el estado en el servidor: se vuelve a consultar (sin reprocesar).
    if (!ok) await analysis.reload();
  }

  const attemptsLeft = data.attempts < MAX_ATTEMPTS;
  const first = data.status === "not_started" && attemptsLeft;
  const retry = data.status === "failed" && attemptsLeft;
  // Reanálisis: reemplaza el resultado solo si el nuevo termina bien (nueva confirmación).
  const redo =
    (data.status === "needs_review" || data.status === "succeeded") &&
    attemptsLeft;
  const status = STATUS[data.status];
  const reviewHeading = () => {
    const heading = document.getElementById("analysis-clauses-title");
    heading?.focus();
    heading?.scrollIntoView?.({ block: "start" });
  };

  return (
    <>
      <Card aria-labelledby="analysis-status-title">
        <h2 id="analysis-status-title">Estado del análisis</h2>
        <p role="status">
          <Badge tone={status.tone}>{status.label}</Badge> Versión{" "}
          {data.policyVersion.versionNumber} · Intentos: {data.attempts} de{" "}
          {MAX_ATTEMPTS}
        </p>
        <AnalysisOrigin analysis={data} currentMode={mode} />
        {data.status === "not_started" && (
          <p>
            SegurIA extraerá con inteligencia artificial las cláusulas de su
            póliza, con su cita textual y número de página. Usted las revisa y
            confirma antes de usarlas.
          </p>
        )}
        {data.processing && (
          <p className="ds-note" role="status">
            Páginas procesadas: {data.processing.pagesProcessed} de{" "}
            {data.processing.totalPages}.
            {data.processing.pagesPending > 0 &&
              ` Páginas pendientes: ${data.processing.pagesPending}.`}
            {data.processing.pagesWithoutText > 0 &&
              ` Páginas sin texto extraíble: ${data.processing.pagesWithoutText}.`}
            {data.processing.coverageStatus === "partial" &&
              " El resultado no cubre todas las páginas y no se presenta como completo."}
          </p>
        )}
        {data.status === "failed" && (
          <Alert tone="error">
            {AI_ERROR_MESSAGES[data.errorCode ?? ""] ??
              "El análisis no se pudo completar."}
          </Alert>
        )}
        {data.status !== "failed" && data.errorCode && (
          <Alert tone="warning">
            El último intento de nuevo análisis no se completó:{" "}
            {AI_ERROR_MESSAGES[data.errorCode] ?? "error del análisis."} Se
            conserva el resultado anterior.
          </Alert>
        )}
        {analyze.error && <Alert tone="error">{analyze.error}</Alert>}
        {analyze.busy && (
          <p role="status">
            Leyendo y analizando el documento por segmentos. No se muestra un
            porcentaje de avance estimado; no cierre esta página.
          </p>
        )}
        <div className="insurance-actions">
          {first && (
            <Button
              type="button"
              loading={analyze.busy}
              disabled={!canRun || confirm.busy}
              onClick={() => void start()}
            >
              Analizar póliza
            </Button>
          )}
          {retry && (
            <Button
              type="button"
              loading={analyze.busy}
              disabled={!canRun || confirm.busy}
              onClick={() => void start()}
            >
              Reintentar análisis
            </Button>
          )}
          {data.status === "needs_review" && (
            <Button
              type="button"
              variant="secondary"
              disabled={analyze.busy}
              onClick={reviewHeading}
            >
              Revisar y confirmar información extraída
            </Button>
          )}
          {redo && canRun && !analyze.busy && !confirm.busy && (
            <ConfirmButton
              label="Volver a analizar con IA"
              question={
                data.status === "succeeded"
                  ? "Se leerá de nuevo el documento con IA. Mientras tanto se conserva su análisis confirmado; si el nuevo termina bien, deberá revisarlo y confirmarlo otra vez, y los análisis guardados sobre esta póliza dejarán de usarse. ¿Desea continuar?"
                  : "Se leerá de nuevo el documento con IA y se reemplazarán las cláusulas pendientes de revisión solo si el nuevo análisis termina bien. ¿Desea continuar?"
              }
              confirmLabel="Sí, volver a analizar"
              busy={analyze.busy}
              onConfirm={() => void start()}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            loading={checking}
            disabled={analyze.busy}
            onClick={() => void checkStatus()}
          >
            Consultar estado del análisis
          </Button>
        </div>
        <p className="ds-note">
          «Consultar estado del análisis» solo revisa el estado guardado; no
          ejecuta un nuevo análisis ni consulta la IA.
        </p>
        <p role="status" aria-live="polite" className="ds-note">
          {checking ? "Consultando el estado del análisis…" : checkNote}
        </p>
        {!attemptsLeft && data.status !== "processing" && (
          <p className="ds-note">
            Alcanzó el máximo de {MAX_ATTEMPTS} intentos de análisis para este
            documento.
          </p>
        )}
        {(first || retry || redo) && !canRun && (
          <p className="ds-note">
            Para analizar se requiere su autorización y que la IA esté
            habilitada.
          </p>
        )}
        {analysis.error && <Alert tone="error">{analysis.error}</Alert>}
      </Card>

      <KeyPolicyData analysis={data} />

      {data.summary.length > 0 && (
        <Card aria-labelledby="analysis-summary-title">
          <h2 id="analysis-summary-title">Resumen</h2>
          <ul>
            {data.summary.map((item, index) => (
              <li key={index}>
                {item.statement}{" "}
                <span className="ds-note">
                  (páginas: {item.pages.join(", ")})
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.status !== "not_started" && (
        <Card aria-labelledby="analysis-clauses-title">
          <h2 id="analysis-clauses-title" tabIndex={-1}>
            Cláusulas encontradas
          </h2>
          {data.clauses.length === 0 ? (
            <p>No hay cláusulas para esta versión.</p>
          ) : (
            <ClauseList clauses={data.clauses} target={target} />
          )}
          {data.status === "needs_review" && (
            <div className="ai-stack ai-confirm">
              <p>
                El Asistente y los análisis de su póliza solo usan las cláusulas
                que usted confirme. Verifíquelas contra el documento: la
                confirmación no se puede deshacer; si más adelante vuelve a
                analizar con IA, el resultado nuevo requerirá una nueva
                confirmación.
              </p>
              <label className="ai-check">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={analyze.busy}
                  onChange={(event) => setReviewed(event.target.checked)}
                />
                Revisé las cláusulas contra mi documento.
              </label>
              <Button
                type="button"
                disabled={!reviewed || analyze.busy}
                loading={confirm.busy}
                onClick={() =>
                  void confirm.run(
                    (token) => ai.confirmAnalysis(token, target),
                    "No pudimos confirmar el análisis.",
                    analysis.setData,
                  )
                }
              >
                Confirmar cláusulas
              </Button>
              {confirm.error && <Alert tone="error">{confirm.error}</Alert>}
            </div>
          )}
        </Card>
      )}

      {data.confirmed && (
        <>
          <Alert tone="success">
            Cláusulas confirmadas. Ya puede consultarlas.
          </Alert>
          <p>
            <Link
              to={`/asegurado/copilot?policyId=${policyId}&versionId=${versionId}`}
            >
              Preguntar a SegurIA Asistente
            </Link>
          </p>
          <PolicyInsights target={target} />
          <CostEstimate target={target} />
        </>
      )}
    </>
  );
}
