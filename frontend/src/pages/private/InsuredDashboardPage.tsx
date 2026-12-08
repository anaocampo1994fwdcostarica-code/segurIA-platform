import { useCallback } from "react";
import { Link } from "react-router-dom";
import { claimStatusLabel } from "../../components/claims/claimLabels";
import { Alert, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import UnreadNotifications from "../../components/notifications/UnreadNotifications";
import { useResource } from "../../hooks/useResource";
import { getInsuredDashboard } from "../../services/dashboardService";

const money = (value: string, currency: string) => {
  const [integer = "0", fraction = "00"] = value.split(".");
  const grouped = new Intl.NumberFormat("es-CR").format(BigInt(integer));
  return `${currency} ${grouped}.${fraction.padEnd(2, "0")}`;
};
const policyNames: Record<string, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

export default function InsuredDashboardPage() {
  const load = useCallback((token: string) => getInsuredDashboard(token), []);
  const resource = useResource(load, "No pudimos cargar su resumen.");
  const dashboard = resource.data?.dashboard;
  if (!dashboard)
    return (
      <main className="phase-page">
        <h1>Mi resumen</h1>
        <LoadState
          error={resource.error}
          label="Cargando su información"
          onRetry={() => void resource.reload()}
        />
      </main>
    );
  return (
    <main className="phase-page dashboard-page">
      <header className="phase-heading-row">
        <div>
          <p className="phase-muted">Información personal</p>
          <h1>Mi resumen</h1>
          <p>
            Un vistazo a sus pólizas y seguimientos. Los datos vienen de sus
            módulos autorizados.
          </p>
        </div>
        <span className="dashboard-updated">
          Actualizado {new Date(dashboard.generatedAt).toLocaleString("es-CR")}
        </span>
      </header>
      {resource.error && <Alert tone="error">{resource.error}</Alert>}
      <section
        className="dashboard-metrics"
        aria-label="Indicadores personales"
      >
        <Card>
          <span>Pólizas activas</span>
          <strong>{dashboard.policies.active}</strong>
          <small>de {dashboard.policies.total} registradas</small>
        </Card>
        <Card>
          <span>Documentos</span>
          <strong>{dashboard.documents.total}</strong>
          <small>en su espacio privado</small>
        </Card>
        <Card>
          <span>Reembolsos e indemnizaciones</span>
          <strong>{dashboard.claims.total}</strong>
          <small>seguimientos personales</small>
        </Card>
        <Card>
          <span>Por revisar</span>
          <strong>{dashboard.policies.pendingAnalysis}</strong>
          <small>análisis de pólizas</small>
        </Card>
      </section>
      <UnreadNotifications notifications={dashboard.notifications} />
      <div className="dashboard-columns">
        <Card>
          <h2>Próximos vencimientos</h2>
          {dashboard.policies.upcomingRenewals.length ? (
            <ul className="dashboard-list">
              {dashboard.policies.upcomingRenewals.map((item) => (
                <li key={item.id}>
                  <strong>
                    {policyNames[item.policyType] ?? item.policyType}
                  </strong>
                  <span>
                    {item.insurerName ?? "Aseguradora no indicada"} ·{" "}
                    {item.renewalDate}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="phase-muted">
              No hay vencimientos próximos registrados.
            </p>
          )}
        </Card>
        <Card>
          <h2>Seguimientos próximos</h2>
          {dashboard.claims.upcomingDeadlines.length ? (
            <ul className="dashboard-list">
              {dashboard.claims.upcomingDeadlines.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  <span>
                    {claimStatusLabel(item.status)} · {item.nextDeadline}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="phase-muted">
              No hay fechas límite próximas registradas.
            </p>
          )}
        </Card>
      </div>
      <Card>
        <div className="phase-heading-row">
          <div>
            <h2>Resumen financiero</h2>
            <p className="phase-muted">
              Cifras calculadas por Finance; CRC y USD se conservan separados.
            </p>
          </div>
          <Link to="/asegurado/finanzas">Ver detalle</Link>
        </div>
        {dashboard.finance.currencies.length ? (
          <div className="dashboard-metrics">
            {dashboard.finance.currencies.map((currency) => (
              <section className="dashboard-currency" key={currency.currency}>
                <h3>{currency.currency}</h3>
                <p>
                  Gastos registrados{" "}
                  <strong>{money(currency.expenses, currency.currency)}</strong>
                </p>
                <p>
                  Reembolsos recibidos{" "}
                  <strong>
                    {money(currency.reimbursementsReceived, currency.currency)}
                  </strong>
                </p>
              </section>
            ))}
          </div>
        ) : (
          <p className="phase-muted">Aún no hay movimientos para resumir.</p>
        )}
      </Card>
      <Card>
        <h2>Accesos rápidos</h2>
        <nav className="dashboard-links" aria-label="Módulos disponibles">
          {dashboard.quickLinks.map((item) => (
            <Link key={item.href} to={item.href}>
              {item.label}
              <span aria-hidden="true"> →</span>
            </Link>
          ))}
        </nav>
      </Card>
      <p className="phase-muted">
        El panel no hace consultas automáticas a inteligencia artificial.
      </p>
    </main>
  );
}
