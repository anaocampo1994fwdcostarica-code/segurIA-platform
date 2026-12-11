// Estado guardado y acciones secundarias, plegados al final del informe.
import { useState } from "react";
import { Badge, Button } from "../design-system";
import type { AiMode, Analysis } from "../../services/intelligenceService";
import AnalysisOrigin from "./AnalysisOrigin";
import { isVerified } from "./clauseGroups";
import ConfirmButton from "./ConfirmButton";

const STATUS = {
  not_started: { label: "Sin analizar", tone: "info" },
  processing: { label: "En proceso", tone: "info" },
  needs_review: { label: "Resumen disponible", tone: "info" },
  succeeded: { label: "Confirmado por usted", tone: "success" },
  failed: { label: "No se completó", tone: "error" },
} as const;

const clock = new Intl.DateTimeFormat("es-CR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const snapshot = (a: Analysis) =>
  [
    a.status,
    a.attempts,
    a.errorCode,
    a.analyzedAt,
    a.clauses.length,
    a.clauses.filter((c) => c.confirmed).length,
    a.clauses.filter(isVerified).length,
  ].join("|");

export default function AnalysisOptions({
  data,
  mode,
  canRun,
  analyzing,
  confirming,
  onReanalyze,
  reload,
}: {
  data: Analysis;
  mode?: AiMode;
  canRun: boolean;
  analyzing: boolean;
  confirming: boolean;
  onReanalyze: () => void;
  /** Solo lectura (GET): nunca ejecuta un análisis ni consume IA. */
  reload: () => Promise<Analysis | null>;
}) {
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState("");
  const { status, processing, policyVersion, attemptsExhausted } = data;
  // Reanálisis: reemplaza el resultado solo si el nuevo termina bien.
  const redo =
    (status === "needs_review" || status === "succeeded") && !attemptsExhausted;

  async function check() {
    if (checking) return;
    setChecking(true);
    setNote("");
    const before = snapshot(data);
    const fresh = await reload();
    setChecking(false);
    if (!fresh) {
      setNote("No se pudo consultar el estado; se conserva lo mostrado.");
      return;
    }
    const time = clock.format(new Date());
    setNote(
      snapshot(fresh) !== before
        ? `Estado actualizado a las ${time}.`
        : `No hay cambios (consultado a las ${time}).`,
    );
  }

  return (
    <details className="analysis-options">
      <summary>Estado y opciones del análisis</summary>
      <p>
        <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge> Versión{" "}
        {policyVersion.versionNumber}
      </p>
      <AnalysisOrigin analysis={data} currentMode={mode} />
      {processing && (
        <p className="ds-note">
          Páginas procesadas: {processing.pagesProcessed} de{" "}
          {processing.totalPages}.
          {processing.pagesPending > 0 &&
            ` Páginas pendientes: ${processing.pagesPending}.`}
          {processing.pagesWithoutText > 0 &&
            ` Páginas sin texto extraíble: ${processing.pagesWithoutText}.`}
        </p>
      )}
      <div className="insurance-actions">
        {redo && canRun && !analyzing && !confirming && (
          <ConfirmButton
            label="Volver a analizar con IA"
            question={
              status === "succeeded"
                ? "Se leerá de nuevo el documento con IA. Mientras tanto se conserva su resumen confirmado; el nuevo deberá confirmarse otra vez, y al hacerlo los análisis guardados sobre esta póliza dejarán de usarse. ¿Desea continuar?"
                : "Se leerá de nuevo el documento con IA y se reemplazará el resumen actual solo si el nuevo análisis termina bien. ¿Desea continuar?"
            }
            confirmLabel="Sí, volver a analizar"
            busy={analyzing}
            onConfirm={onReanalyze}
          />
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          loading={checking}
          disabled={analyzing}
          onClick={() => void check()}
        >
          Consultar estado del análisis
        </Button>
      </div>
      {redo && !canRun && (
        <p className="ds-note">
          Para volver a analizar se requiere su autorización y que la IA esté
          habilitada.
        </p>
      )}
      <p className="ds-note">
        Consultar el estado solo revisa lo guardado; no ejecuta un análisis ni
        consulta la IA.
      </p>
      <p role="status" aria-live="polite" className="ds-note">
        {checking ? "Consultando el estado del análisis…" : note}
      </p>
    </details>
  );
}
