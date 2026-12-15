import { Link } from "react-router-dom";
import { Card } from "../design-system";
import Icon, { type IconName } from "../private/Icon";
import type { InsuredDashboard } from "../../services/dashboardService";
import { formatDate } from "../../utils/format";

type ActivePolicy = NonNullable<
  InsuredDashboard["policies"]["activeList"]
>[number];

const TYPES: Record<string, { label: string; icon: IconName }> = {
  medical: { label: "Seguro médico", icon: "health" },
  auto: { label: "Seguro de automóvil", icon: "car" },
  life: { label: "Seguro de vida", icon: "policy" },
  travel: { label: "Seguro de viaje", icon: "globe" },
  home: { label: "Seguro de hogar", icon: "home" },
};
const VISIBLE = 3;

/** Solo lo que está registrado: sin vigencias, números ni coberturas supuestas. */
function validity({ startDate, endDate, renewalDate }: ActivePolicy) {
  if (startDate && endDate)
    return `Vigencia: ${formatDate(startDate)} – ${formatDate(endDate)}`;
  if (startDate) return `Vigente desde ${formatDate(startDate)}`;
  if (endDate) return `Vigente hasta ${formatDate(endDate)}`;
  if (renewalDate) return `Renovación: ${formatDate(renewalDate)}`;
  return "Vigencia sin registrar";
}

export default function ActivePolicies({
  policies,
}: {
  policies: ActivePolicy[] | undefined;
}) {
  return (
    <Card className="dash-panel" aria-labelledby="dash-policies-title">
      <header className="dash-panel__head">
        <Icon name="policy" />
        <div className="dash-panel__title">
          <h2 id="dash-policies-title">Mis pólizas activas</h2>
        </div>
        <Link className="dash-link" to="/asegurado/polizas#mis-polizas">
          Ver todas <Icon name="arrow" />
        </Link>
      </header>
      {!policies ? (
        <p className="dash-empty">
          No disponible: no pudimos obtener sus pólizas.
        </p>
      ) : policies.length === 0 ? (
        <p className="dash-empty">No tiene pólizas activas registradas.</p>
      ) : (
        <ul className="dash-policies">
          {policies.slice(0, VISIBLE).map((policy) => {
            const type = TYPES[policy.policyType] ?? {
              label: "Seguro",
              icon: "policy" as IconName,
            };
            return (
              <li key={policy.id}>
                <Link to={`/asegurado/polizas/${policy.id}`}>
                  <span className="icon-badge">
                    <Icon name={type.icon} />
                  </span>
                  <span className="dash-policies__text">
                    <strong>{type.label}</strong>
                    <span>
                      {[
                        policy.insurerName ?? "Aseguradora sin registrar",
                        policy.productName,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </span>
                    <span>
                      {policy.policyNumberMasked.startsWith("•")
                        ? `Póliza: ${policy.policyNumberMasked}`
                        : "Número sin confirmar"}
                    </span>
                    <span>{validity(policy)}</span>
                  </span>
                  <span className="claims-chip claims-chip--success">
                    Activa
                  </span>
                  <Icon name="arrow" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {policies && policies.length > VISIBLE && (
        <p className="dash-note">
          Se muestran {VISIBLE} de {policies.length} pólizas activas.
        </p>
      )}
    </Card>
  );
}
