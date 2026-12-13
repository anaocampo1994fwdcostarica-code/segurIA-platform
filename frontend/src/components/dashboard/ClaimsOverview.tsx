import { Card } from "../design-system";
import type { InsuredDashboard } from "../../services/dashboardService";

/** Reembolsos agrupados en lenguaje corriente; los grupos suman el total de trámites. */
export default function ClaimsOverview({
  overview,
}: {
  overview: InsuredDashboard["claimsOverview"];
}) {
  return (
    <Card aria-labelledby="claims-overview-title">
      <h2 id="claims-overview-title">Resumen de mis reembolsos</h2>
      {!overview ? (
        <p>No disponible: no pudimos obtener el estado de sus trámites.</p>
      ) : overview.total === 0 ? (
        <p>Todavía no tiene trámites de reembolso registrados.</p>
      ) : (
        <ClaimGroups byStatus={overview.byStatus} />
      )}
    </Card>
  );
}

function ClaimGroups({ byStatus }: { byStatus: Record<string, number> }) {
  const sum = (...statuses: string[]) =>
    statuses.reduce((total, status) => total + (byStatus[status] ?? 0), 0);
  const partiallyPaid = sum("partially_paid");
  const groups = [
    { label: "Pendientes de presentar", count: sum("draft", "ready_to_send") },
    {
      label: "En trámite",
      count: sum("submitted", "in_review", "information_required"),
    },
    {
      label: "Aprobados pendientes de pago",
      count: sum("approved", "partially_approved", "partially_paid"),
      note:
        partiallyPaid > 0
          ? `de ellos, ${partiallyPaid} con pago parcial`
          : undefined,
    },
    { label: "Pagados", count: sum("paid") },
    { label: "Rechazados", count: sum("rejected"), onlyIfAny: true },
    { label: "Cerrados", count: sum("closed"), onlyIfAny: true },
  ].filter((group) => !group.onlyIfAny || group.count > 0);

  return (
    <>
      <dl className="insured-dashboard__claims">
        {groups.map((group) => (
          <div key={group.label}>
            <dt>{group.label}</dt>
            <dd className="insured-dashboard__figure">{group.count}</dd>
            {group.note && (
              <dd className="insured-dashboard__note">{group.note}</dd>
            )}
          </div>
        ))}
      </dl>
      <p className="insured-dashboard__note">
        Son estados que usted registró; la aseguradora no los ha confirmado.
      </p>
    </>
  );
}
