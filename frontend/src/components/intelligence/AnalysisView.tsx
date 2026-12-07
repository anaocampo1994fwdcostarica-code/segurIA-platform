// Estado, resumen, cláusulas y confirmación del análisis de una versión de póliza.
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { AI_ERROR_MESSAGES } from "../../services/aiErrors";
import * as ai from "../../services/intelligenceService";
import ClauseList from "./ClauseList";
import LoadState from "./LoadState";
import ModeNotice from "./ModeNotice";
import QuestionForm from "./QuestionForm";

const MAX_ATTEMPTS = 3;
const STATUS = {
  not_started: { label: "Sin analizar", tone: "info" },
  processing: { label: "En proceso", tone: "info" },
  needs_review: { label: "Pendiente de su revisión", tone: "warning" },
  succeeded: { label: "Confirmado", tone: "success" },
  failed: { label: "No se completó", tone: "error" },
} as const;

export default function AnalysisView({
  target,
  mode,
  canRun,
}: {
  target: ai.Target;
  mode: ai.AiMode | undefined;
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
  const data = analysis.data;

  if (!data)
    return (
      <LoadState
        error={analysis.error}
        label="Cargando el análisis"
        onRetry={() => void analysis.reload()}
      />
    );

  async function start() {
    confirm.setError(null);
    setReviewed(false);
    const ok = await analyze.run(
      (token) =>
        ai.analyzePolicy(token, target, data?.status === "needs_review"),
      "No pudimos analizar la póliza.",
      analysis.setData,
    );
    // Las cláusulas pueden haber cambiado: la revisión se pide de nuevo.
    setReviewed(false);
    // Un fallo cambia el estado en el servidor: se vuelve a consultar (sin reprocesar).
    if (!ok) await analysis.reload();
  }

  const canStart =
    ["not_started", "failed", "needs_review"].includes(data.status) &&
    data.attempts < MAX_ATTEMPTS;
  const status = STATUS[data.status];

  return (
    <>
      <Card aria-labelledby="analysis-status-title">
        <h2 id="analysis-status-title">Estado del análisis</h2>
        <p role="status">
          <Badge tone={status.tone}>{status.label}</Badge> Versión{" "}
          {data.policyVersion.versionNumber} · Intentos: {data.attempts} de{" "}
          {MAX_ATTEMPTS}
        </p>
        {/* El aviso del resultado solo se repite si la página no lo muestra ya. */}
        {data.mode !== mode && <ModeNotice mode={data.mode} />}
        {data.status === "not_started" && (
          <p>
            PolicyReader extraerá las cláusulas con su cita textual y número de
            página.
          </p>
        )}
        {data.status === "failed" && (
          <Alert tone="error">
            {AI_ERROR_MESSAGES[data.errorCode ?? ""] ??
              "El análisis no se pudo completar."}
          </Alert>
        )}
        {analyze.error && <Alert tone="error">{analyze.error}</Alert>}
        {analyze.busy && (
          <p role="status">
            Analizando el documento. Puede tardar hasta un minuto y medio; no
            cierre esta página.
          </p>
        )}
        <div className="insurance-actions">
          {canStart && (
            <Button
              type="button"
              variant={data.status === "needs_review" ? "secondary" : "primary"}
              loading={analyze.busy}
              disabled={!canRun || confirm.busy}
              onClick={() => void start()}
            >
              {data.status === "not_started"
                ? "Analizar póliza"
                : "Volver a analizar"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => void analysis.reload()}
          >
            Actualizar estado
          </Button>
        </div>
        {canStart && !canRun && (
          <p className="ds-note">
            Para analizar se requiere su autorización y que la IA esté
            habilitada.
          </p>
        )}
        {analysis.error && <Alert tone="error">{analysis.error}</Alert>}
      </Card>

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
          <h2 id="analysis-clauses-title">Cláusulas encontradas</h2>
          {data.clauses.length === 0 ? (
            <p>No hay cláusulas para esta versión.</p>
          ) : (
            <ClauseList clauses={data.clauses} target={target} />
          )}
          {data.status === "needs_review" && (
            <div className="ai-stack ai-confirm">
              <p>
                Copilot y los agentes solo usan las cláusulas que usted
                confirme. Verifíquelas contra el documento: la confirmación no
                se puede deshacer ni permite volver a analizar.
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
              Preguntar en SegurIA Copilot
            </Link>{" "}
            · <Link to="/asegurado/agentes">Ir a Agentes IA</Link>
          </p>
          {canRun && <QuestionForm target={target} />}
        </>
      )}
    </>
  );
}
