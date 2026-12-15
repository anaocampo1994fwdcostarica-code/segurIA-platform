// Observaciones sobre las finanzas del titular. Cambiar los filtros solo vuelve a leer lo
// guardado; un análisis nuevo se pide con el botón.
import { useCallback } from "react";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { FinanceInsightFilters } from "../../types/insights";
import LoadState from "../intelligence/LoadState";
import InsightPanel from "./InsightPanel";
import RefreshControls from "./RefreshControls";

const SOURCES = {
  currencies: "totales por moneda",
  monthly: "movimientos por mes",
} as const;

export default function FinanceInsights({
  filters,
}: {
  filters: FinanceInsightFilters;
}) {
  const { from, to, currency, policyId } = filters;
  const load = useCallback(
    (token: string) =>
      insights.getFinanceInsights(token, { from, to, currency, policyId }),
    [from, to, currency, policyId],
  );
  const resource = useResource(load, "No pudimos cargar las observaciones.");
  const refresh = useAction();
  const data = resource.data;
  if (!data)
    return (
      <LoadState
        error={resource.error}
        label="Cargando observaciones"
        onRetry={() => void resource.reload()}
      />
    );
  const view = data.insights;
  return (
    <div className="phase-agent ai-stack">
      <InsightPanel
        view={view}
        title="Resultado del análisis"
        disclaimer={view.data?.disclaimer}
      >
        {(financial) => (
          <>
            {financial.summary && <p>{financial.summary}</p>}
            {(financial.observations ?? []).length > 0 && (
              <ul aria-label="Observaciones">
                {financial.observations?.map((item, index) => (
                  <li key={index}>
                    {item.statement}{" "}
                    <span className="ds-note">
                      (origen: {SOURCES[item.source] ?? "sus registros"})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </InsightPanel>
      <RefreshControls
        views={[view]}
        busy={refresh.busy}
        error={refresh.error ?? resource.error}
        note="Las cifras las calcula SegurIA con sus registros; la inteligencia artificial solo las explica."
        onCheck={() => void resource.reload()}
        onRefresh={() =>
          void refresh.run(
            (token) =>
              insights.requestFinanceInsights(token, {
                from,
                to,
                currency,
                policyId,
              }),
            "No pudimos solicitar el análisis.",
            resource.setData,
          )
        }
      />
    </div>
  );
}
