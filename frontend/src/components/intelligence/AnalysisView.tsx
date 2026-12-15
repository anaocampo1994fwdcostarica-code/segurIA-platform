// Informe del análisis de una versión de póliza: se muestra sin confirmar nada.
import { useCallback, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAction } from "../../hooks/useAction";
import { usePolling } from "../../hooks/usePolling";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import PolicyInsights from "../insights/PolicyInsights";
import AnalysisOptions from "./AnalysisOptions";
import AnalysisStatus from "./AnalysisStatus";
import { isVerified, uniqueClauses } from "./clauseGroups";
import KeyPolicyData from "./KeyPolicyData";
import LoadState from "./LoadState";
import PolicyExplanation from "./PolicyExplanation";
import ReviewBanner from "./ReviewBanner";

const PROCESSING_POLLS = 30;
// Por si la pantalla se abre antes de que el servidor registre un análisis ya solicitado.
const NOT_STARTED_POLLS = 3;

export default function AnalysisView({
  target,
  mode,
  canRun,
  startRequested = false,
  onStartHandled,
}: {
  target: ai.Target;
  mode?: ai.AiMode;
  canRun: boolean;
  /** El titular acaba de autorizar la IA en esta pantalla (un clic, nunca una carga). */
  startRequested?: boolean;
  onStartHandled?: () => void;
}) {
  const { policyId, versionId } = target;
  const load = useCallback(
    (token: string) => ai.getAnalysis(token, { policyId, versionId }),
    [policyId, versionId],
  );
  const analysis = useResource(load, "No pudimos cargar el análisis.");
  const analyze = useAction();
  const confirm = useAction();
  const data = analysis.data;

  let polls = 0;
  if (data?.status === "processing") polls = PROCESSING_POLLS;
  else if (data?.status === "not_started" && canRun && !data.attemptsExhausted)
    polls = NOT_STARTED_POLLS;
  const pollingStopped = usePolling(
    analysis.reload,
    polls > 0 && !analyze.busy && !confirm.busy,
    polls,
  );

  async function start() {
    confirm.setError(null);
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

  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (!startRequested || !data) return;
    onStartHandled?.();
    if (canRun && data.status === "not_started" && !data.attemptsExhausted)
      void startRef.current();
  }, [startRequested, data, canRun, onStartHandled]);

  if (!data)
    return (
      <LoadState
        error={analysis.error}
        label="Cargando el análisis"
        onRetry={() => void analysis.reload()}
      />
    );

  async function confirmShown(clauseId: string | undefined) {
    const ok = await confirm.run(
      (token) => ai.confirmAnalysis(token, target, clauseId),
      "No pudimos confirmar el análisis.",
      analysis.setData,
    );
    // El análisis pudo cambiar en el servidor: se vuelve a consultar (GET).
    if (!ok) await analysis.reload();
  }

  const hasResult =
    data.status === "needs_review" ||
    data.status === "succeeded" ||
    (data.status !== "not_started" && data.clauses.length > 0);

  return (
    <>
      <AnalysisStatus
        data={data}
        policyId={policyId}
        hasResult={hasResult}
        analyzing={analyze.busy}
        pollingStopped={pollingStopped}
        canRun={canRun}
        disabled={confirm.busy}
        onStart={() => void start()}
        errors={[analyze.error, analysis.error]}
      />

      {hasResult && (
        <>
          <ReviewBanner
            target={target}
            confirmed={data.confirmed}
            canConfirm={data.status === "needs_review"}
            unverified={
              uniqueClauses(data.clauses).filter((c) => !isVerified(c)).length
            }
            simulated={data.mode === "simulated"}
            partial={data.processing?.coverageStatus === "partial"}
            onConfirm={() => void confirmShown(data.clauses[0]?.id)}
            busy={confirm.busy}
            disabled={analyze.busy}
            error={confirm.error}
          />
          <KeyPolicyData analysis={data} target={target} />
          <PolicyExplanation
            key={target.versionId}
            policyId={target.policyId}
            versionId={target.versionId}
          />
        </>
      )}

      <PolicyInsights
        target={target}
        analysis={data}
        onUpdated={analysis.setData}
        disabled={analyze.busy || confirm.busy || data.status === "processing"}
      />

      {data.confirmed && (
        <>
          <p>
            <Link
              to={`/asegurado/estimar-costos?policyId=${encodeURIComponent(target.policyId)}&versionId=${encodeURIComponent(target.versionId)}`}
            >
              Estimar costos con esta póliza
            </Link>
          </p>
        </>
      )}

      {data.attemptsExhausted && hasResult && data.status !== "processing" && (
        <p className="ds-note">
          Se alcanzó el máximo de {data.attemptsLimit} intentos de análisis
          automático para este documento. El límite no omite secciones: impide
          nuevos intentos con IA y se conserva el último resultado. “Actualizar
          análisis” vuelve a leer el PDF sin modelo.
        </p>
      )}
      {data.status !== "not_started" && (
        <AnalysisOptions
          data={data}
          mode={mode}
          canRun={canRun}
          analyzing={analyze.busy}
          confirming={confirm.busy}
          onReanalyze={() => void start()}
          reload={analysis.reload}
        />
      )}
    </>
  );
}
