import { Link } from "react-router-dom";
import { Card } from "../design-system";
import Icon from "../private/Icon";
import ClaimStatusChip from "../claims/ClaimStatusChip";
import "../claims/claims-center.css";
import type { InsuredDashboard } from "../../services/dashboardService";
import { formatDate, formatMoney } from "../../utils/format";

/** Los últimos trámites; cada fila abre su detalle en Mis reembolsos. */
export default function RecentClaims({
  claims,
}: {
  claims: InsuredDashboard["claims"]["recent"];
}) {
  return (
    <Card
      className="dash-panel dash-recent"
      aria-labelledby="dash-recent-title"
    >
      <header className="dash-panel__head">
        <Icon name="document" />
        <div className="dash-panel__title">
          <h2 id="dash-recent-title">Reembolsos recientes</h2>
        </div>
        <Link className="dash-link" to="/asegurado/reembolsos">
          Ver todos <Icon name="arrow" />
        </Link>
      </header>
      {!claims ? (
        <p className="dash-empty">
          No disponible: no pudimos obtener sus reembolsos.
        </p>
      ) : claims.length === 0 ? (
        <p className="dash-empty">Aún no tiene reembolsos registrados.</p>
      ) : (
        <table className="dash-table">
          <thead>
            <tr>
              <th scope="col">Consulta / Trámite</th>
              <th scope="col" className="dash-table__money">
                Solicitado
              </th>
              <th scope="col" className="dash-table__money dash-table__wide">
                Recibido
              </th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => (
              <tr key={claim.id}>
                <td>
                  <Link
                    to={`/asegurado/reembolsos?reembolso=${encodeURIComponent(claim.id)}`}
                  >
                    {claim.careLabel}
                  </Link>
                  <span className="dash-table__meta">
                    {claim.trackingNumber ?? "Sin número de seguimiento"} ·
                    Atención: {formatDate(claim.eventDate)}
                  </span>
                </td>
                <td className="dash-table__money">
                  {formatMoney(claim.amountRequested, claim.currency)}
                </td>
                <td className="dash-table__money dash-table__wide">
                  {formatMoney(claim.amountReceived, claim.currency)}
                </td>
                <td>
                  <ClaimStatusChip status={claim.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
