import { Link, useNavigate } from "react-router-dom";
import { Cell, Pie, PieChart } from "recharts";
import { Card } from "../design-system";
import Icon from "../private/Icon";
import { CLAIM_GROUPS, claimGroupPath } from "../claims/claimGroups";
import type { InsuredDashboard } from "../../services/dashboardService";

// Un color por grupo, fijo aunque otros estén en cero.
const COLORS: Record<string, string> = {
  "pendientes-presentar": "#90e0ef",
  "en-tramite": "#00b4d4",
  "aprobados-pendientes": "#0077aa",
  pagados: "#07075c",
  rechazados: "#a32929",
  cerrados: "#7d8c9c",
};

/** Dona y leyenda: cada categoría abre Mis reembolsos filtrado. Aquí no se cambia nada. */
export default function ClaimStatusPanel({
  overview,
}: {
  overview: InsuredDashboard["claimsOverview"];
}) {
  const navigate = useNavigate();
  const groups = CLAIM_GROUPS.map((group) => ({
    ...group,
    count: group.statuses.reduce(
      (total, status) => total + (overview?.byStatus[status] ?? 0),
      0,
    ),
  })).filter((group) => !group.onlyIfAny || group.count > 0);
  const slices = groups.filter((group) => group.count > 0);
  const partial = overview?.byStatus.partially_paid ?? 0;

  return (
    <Card className="dash-panel" aria-labelledby="dash-status-title">
      <header className="dash-panel__head">
        <span className="icon-badge">
          <Icon name="refund" />
        </span>
        <div className="dash-panel__title">
          <h2 id="dash-status-title">Estado de mis reembolsos</h2>
        </div>
      </header>
      {!overview ? (
        <p className="dash-empty">
          No disponible: no pudimos obtener el estado de sus trámites.
        </p>
      ) : overview.total === 0 ? (
        <p className="dash-empty">
          Todavía no tiene trámites de reembolso registrados.
        </p>
      ) : (
        <div className="dash-status">
          <div className="dash-donut">
            {/* La leyenda es la versión accesible y con teclado de los segmentos. */}
            <div aria-hidden="true">
              <PieChart width={160} height={160} accessibilityLayer={false}>
                <Pie
                  data={slices}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={52}
                  outerRadius={78}
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={false}
                  rootTabIndex={-1}
                  onClick={(_, index) =>
                    navigate(claimGroupPath(slices[index]!.param))
                  }
                >
                  {slices.map((group) => (
                    <Cell
                      key={group.param}
                      fill={COLORS[group.param]}
                      cursor="pointer"
                    />
                  ))}
                </Pie>
              </PieChart>
            </div>
            <p className="dash-donut__total">
              <strong>{overview.total}</strong>
              <span>{overview.total === 1 ? "Trámite" : "Trámites"}</span>
            </p>
          </div>
          <ul className="dash-legend-list">
            {groups.map((group) => (
              <li key={group.param}>
                <Link to={claimGroupPath(group.param)}>
                  <span
                    className="dash-dot"
                    style={{ background: COLORS[group.param] }}
                    aria-hidden="true"
                  />
                  <span>{group.label}</span>
                  <strong>{group.count}</strong>
                  <Icon name="arrow" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="dash-note">
        Pendientes de presentar = trámites en preparación o listos para enviar.
        Aprobados pendientes de pago = trámites aprobados que aún no completan
        su pago.
      </p>
      <p className="dash-note">
        {partial > 0 && `Pendientes de pago: ${partial} con pago parcial. `}
        Son estados que usted registró; la aseguradora no los ha confirmado.
      </p>
    </Card>
  );
}
