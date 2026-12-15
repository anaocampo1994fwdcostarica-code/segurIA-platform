// Resultado de coberturas ya guardado de una versión de póliza. Solo lectura: si no existe o no
// se puede leer, la pantalla sigue igual.
import { useCallback } from "react";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { Target } from "../../services/intelligenceService";
import InsightPanel from "./InsightPanel";
import PointsList from "./PointsList";

export default function SavedCoverage({ target }: { target: Target }) {
  const { policyId, versionId } = target;
  const load = useCallback(
    (token: string) => insights.getPolicyInsights(token, policyId, versionId),
    [policyId, versionId],
  );
  const view = useResource(load, "No pudimos cargar el análisis.").data
    ?.coverage;
  if (!view?.data) return null;
  return (
    <InsightPanel
      view={view}
      title="Análisis guardado de coberturas"
      disclaimer={view.data.disclaimer}
      headingLevel={2}
    >
      {(data) => (
        <PointsList
          points={data.points}
          target={target}
          label="Coberturas del análisis guardado"
        />
      )}
    </InsightPanel>
  );
}
