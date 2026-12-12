import type { AiMode, Analysis } from "../../services/intelligenceService";
import { formatDateTime } from "../../utils/format";

/**
 * Origen del resultado GUARDADO (no del proveedor activo ahora): simulador, modelo real o sin
 * registro. La verificación de cita y página se muestra en cada cláusula.
 */
export default function AnalysisOrigin({
  analysis,
  currentMode,
}: {
  analysis: Pick<Analysis, "status" | "mode" | "model" | "analyzedAt">;
  currentMode: AiMode | undefined;
}) {
  if (analysis.status === "not_started") return null;
  const when = analysis.analyzedAt
    ? ` Análisis del ${formatDateTime(analysis.analyzedAt).replace(/\.$/, "")}.`
    : "";
  let origin: string;
  if (analysis.mode === "live")
    origin = `Origen de este análisis: modelo de IA real${
      analysis.model ? ` (modelo ${analysis.model})` : ""
    }.${when}`;
  else if (analysis.mode === "simulated")
    origin = `Origen de este análisis: simulador de SegurIA; no lo produjo un modelo de IA real.${when}${
      currentMode === "live"
        ? " La IA real está activa ahora: puede volver a analizar con IA para obtener una lectura real."
        : ""
    }`;
  else if (analysis.mode === "none")
    origin = `Lectura automática del documento, sin modelo de IA.${when}`;
  else origin = "No hay registro del origen de este análisis.";
  return (
    <p className="ds-note" data-testid="analysis-origin">
      {origin}
    </p>
  );
}
