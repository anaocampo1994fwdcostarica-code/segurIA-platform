// Confirmación, estado y cláusulas del análisis de una versión de póliza.
import { useCallback, useState } from "react";
import { Alert, Badge, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { AI_ERROR_MESSAGES } from "../../services/aiErrors";
import * as ai from "../../services/intelligenceService";
import AnalysisOrigin from "./AnalysisOrigin";
import { isVerified, uniqueClauses } from "./clauseGroups";
import ConfirmButton from "./ConfirmButton";
import KeyPolicyData, { DETAIL_HEADING_ID } from "./KeyPolicyData";
import LoadState from "./LoadState";
import PlainSummary from "./PlainSummary";
import ReviewBanner, { REVIEW_HEADING_ID } from "./ReviewBanner";
import CostEstimate from "../insights/CostEstimate";
import PolicyInsights from "../insights/PolicyInsights";

const MAX_ATTEMPTS = 3;
const STATUS = {
  not_started: { label: "Sin analizar", tone: "info" },
  processing: { label: "En proceso", tone: "info" },
  needs_review: { label: "Pendiente de su confirmación", tone: "warning" },
  succeeded: { label: "Confirmado por usted", tone: "success" },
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
    a.clauses.filter(isVerified).length,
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
  // La casilla vale solo para el análisis que se tenía a la vista al marcarla.
  const [reviewedKey, setReviewedKey] = useState<string | null>(null);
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

  const shownKey = JSON.stringify([
    data.analyzedAt,
    ...data.clauses.map((clause) => clause.id),
  ]);

  async function confirmShown() {
    const ok = await confirm.run(
      (token) => ai.confirmAnalysis(token, target),
      "No pudimos confirmar el análisis.",
      (confirmed) => {
        setReviewedKey(null);
        analysis.setData(confirmed);
      },
    );
    // El análisis pudo cambiar en el servidor: se vuelve a consultar (GET).
    if (!ok) await analysis.reload();
  }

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
    setReviewedKey(null);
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
  const reviewable =
    data.status === "needs_review" || data.status === "succeeded";
  const focusHeading = (id: string) => {
    const heading = document.getElementById(id);
    heading?.focus();
    heading?.scrollIntoView?.({ block: "start" });
  };

  return (
    <>
      {reviewable && (
        <ReviewBanner
          target={target}
          confirmed={data.status === "succeeded"}
          unverified={
            uniqueClauses(data.clauses).filter((c) => !isVerified(c)).length
          }
          reviewed={reviewedKey === shownKey}
          onReviewedChange={(value) => setReviewedKey(value ? shownKey : null)}
          onConfirm={() => void confirmShown()}
          onReview={() => focusHeading(DETAIL_HEADING_ID)}
          busy={confirm.busy}
          disabled={analyze.busy}
          error={confirm.error}
        />
      )}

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

      <KeyPolicyData analysis={data} target={target}>
        <PlainSummary analysis={data} />
      </KeyPolicyData>

      {data.status === "needs_review" && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => focusHeading(REVIEW_HEADING_ID)}
        >
          Ir al paso de confirmación
        </Button>
      )}

      {data.confirmed && (
        <>
          <PolicyInsights target={target} />
          <CostEstimate target={target} />
        </>
      )}
    </>
  );
}
