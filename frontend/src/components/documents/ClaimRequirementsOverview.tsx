// Requisitos de los reembolsos abiertos, para Mis documentos. Solo lee lo guardado.
import { Link } from "react-router-dom";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { DocumentCheckData } from "../../types/insights";
import { claimStatusLabel } from "../claims/claimLabels";
import InsightPanel from "../insights/InsightPanel";
import RequirementList from "../insights/RequirementList";
import LoadState from "../intelligence/LoadState";

const ITEM_STATUS: Record<
  DocumentCheckData["items"][number]["status"],
  string
> = {
  present: "Entregado",
  missing: "Falta",
  unknown: "Sin confirmar",
};

export default function ClaimRequirementsOverview() {
  const resource = useResource(
    insights.getDocumentInsights,
    "No pudimos cargar los requisitos de sus reembolsos.",
  );
  if (!resource.data)
    return (
      <LoadState
        error={resource.error}
        label="Cargando requisitos de sus reembolsos"
        onRetry={() => void resource.reload()}
      />
    );
  const claims = resource.data.claimRequirements ?? [];
  if (claims.length === 0) return null;
  return (
    <section className="dl-card ai-stack" aria-labelledby="dl-requirements">
      <h2 id="dl-requirements">Requisitos de sus reembolsos abiertos</h2>
      {claims.map((claim) => (
        <details key={claim.claimId}>
          <summary>
            {claim.claimTitle} · {claimStatusLabel(claim.claimStatus)}
          </summary>
          <div className="ai-stack">
            <RequirementList
              requirements={claim.requirements}
              missingCount={claim.missingCount}
              note={claim.note}
            />
            {claim.documentCheck.data && (
              <InsightPanel
                view={claim.documentCheck}
                disclaimer={claim.documentCheck.data.disclaimer}
              >
                {(check) => (
                  <ul>
                    {check.items.map((item) => (
                      <li key={item.requirementId}>
                        <strong>{item.label}</strong> ·{" "}
                        {ITEM_STATUS[item.status]}
                      </li>
                    ))}
                  </ul>
                )}
              </InsightPanel>
            )}
            <Link
              to={`/asegurado/reembolsos?reembolso=${encodeURIComponent(claim.claimId)}`}
            >
              Ver el reembolso
            </Link>
          </div>
        </details>
      ))}
    </section>
  );
}
