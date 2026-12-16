import { Link } from "react-router-dom";
import { Card } from "../design-system";
import type { PolicySummary } from "../../services/insuranceService";
import { formatDate } from "../../utils/format";

const TYPES: Record<PolicySummary["policyType"], string> = {
  medical: "Seguro médico",
  auto: "Seguro de automóvil",
  life: "Seguro de vida",
  travel: "Seguro de viaje",
  home: "Seguro de hogar",
};

function validity({ startDate, endDate, renewalDate }: PolicySummary) {
  if (startDate && endDate)
    return `${formatDate(startDate)} – ${formatDate(endDate)}`;
  if (endDate) return `hasta ${formatDate(endDate)}`;
  if (startDate) return `desde ${formatDate(startDate)}`;
  if (renewalDate) return `renovación ${formatDate(renewalDate)}`;
  return "Vigencia sin registrar";
}

/**
 * Resumen de la póliza confirmada, con «Ver análisis» como acción principal y «Subir nueva versión»
 * como secundaria. Solo muestra lo registrado: nada se completa ni se supone.
 */
export default function ConfirmedPolicySummary({
  policy,
}: {
  policy: PolicySummary;
}) {
  const version = policy.currentVersion;
  const analysis = `/asegurado/polizas/${policy.id}/analisis${
    version ? `?versionId=${encodeURIComponent(version.id)}` : ""
  }`;
  return (
    <Card aria-labelledby="confirmed-policy-title">
      <span className="insurance-tag">{TYPES[policy.policyType]}</span>
      <h2 id="confirmed-policy-title">Su póliza confirmada</h2>
      <dl className="insurance-summary">
        <div>
          <dt>Aseguradora</dt>
          <dd>{policy.insurerName ?? "Aseguradora sin registrar"}</dd>
        </div>
        {policy.productName && (
          <div>
            <dt>Producto</dt>
            <dd>{policy.productName}</dd>
          </div>
        )}
        <div>
          <dt>Vigencia</dt>
          <dd>{validity(policy)}</dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>
            Vigente · versión {version?.versionNumber ?? 1} ·{" "}
            {policy.policyNumberMasked}
          </dd>
        </div>
      </dl>
      <div className="insurance-actions">
        <Link className="ds-button ds-button--primary" to={analysis}>
          Ver análisis
        </Link>
        <Link
          className="ds-button ds-button--secondary"
          to={`/asegurado/polizas/${policy.id}#nueva-version`}
        >
          Subir nueva versión
        </Link>
      </div>
    </Card>
  );
}
