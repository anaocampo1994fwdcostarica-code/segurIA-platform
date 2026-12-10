import { useCallback } from "react";
import { Link } from "react-router-dom";
import { claimStatusLabel } from "../../components/claims/claimLabels";
import EmptyState from "../../components/dashboard/EmptyState";
import ModuleTiles from "../../components/dashboard/ModuleTiles";
import PortalHero from "../../components/dashboard/PortalHero";
import StatCard from "../../components/dashboard/StatCard";
import { Alert, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import UnreadNotifications from "../../components/notifications/UnreadNotifications";
import type { IconName } from "../../components/private/Icon";
import { useResource } from "../../hooks/useResource";
import { getInsuredDashboard } from "../../services/dashboardService";
import { formatDate, formatDateTime, formatMoney } from "../../utils/format";

const policyNames: Record<string, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

// Icono de cada acceso rápido que entrega el backend.
const linkIcons: Record<string, IconName> = {
  "/asegurado/polizas": "policy",
  "/asegurado/reembolsos": "refund",
  "/asegurado/finanzas": "finance",
  "/asegurado/copilot": "copilot",
  "/asegurado/asistencia": "assistance",
};

export default function InsuredDashboardPage() {
  const load = useCallback((token: string) => getInsuredDashboard(token), []);
  const resource = useResource(load, "No pudimos cargar su resumen.");
  const dashboard = resource.data?.dashboard;
  if (!dashboard)
    return (
      <div className="phase-page">
        <h1>Mi resumen</h1>
        <LoadState
          error={resource.error}
          label="Cargando su información"
          onRetry={() => void resource.reload()}
        />
      </div>
    );
  return (
    <div className="phase-page dashboard-page">
      <PortalHero
        eyebrow="Información personal"
        title="Mi resumen"
        lead="Un vistazo a sus pólizas y seguimientos. Los datos vienen de sus módulos autorizados."
      >
        <span className="portal-hero__chip">
          Actualizado {formatDateTime(dashboard.generatedAt)}
        </span>
      </PortalHero>
      {resource.error && <Alert tone="error">{resource.error}</Alert>}
      <section className="stat-grid" aria-label="Indicadores personales">
        <StatCard
          icon="policy"
          label="Pólizas activas"
          value={dashboard.policies.active}
          hint={`de ${dashboard.policies.total} registradas`}
          to="/asegurado/polizas"
          linkLabel="Ver mis pólizas"
        />
        <StatCard
          icon="folder"
          label="Documentos"
          value={dashboard.documents.total}
          hint="en su espacio privado"
          to="/asegurado/documentos"
          linkLabel="Ver mis documentos"
        />
        <StatCard
          icon="refund"
          label="Reembolsos e indemnizaciones"
          value={dashboard.claims.total}
          hint="seguimientos personales"
          to="/asegurado/reembolsos"
          linkLabel="Ver seguimientos"
        />
        <StatCard
          icon="document"
          label="Por revisar"
          value={dashboard.policies.pendingAnalysis}
          hint="análisis de pólizas"
        />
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
                    {item.renewalDate && formatDate(item.renewalDate)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="policy"
              message="No hay vencimientos próximos registrados."
            />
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
                    {claimStatusLabel(item.status)} ·{" "}
                    {item.nextDeadline && formatDate(item.nextDeadline)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="refund"
              message="No hay fechas límite próximas registradas."
            />
          )}
        </Card>
      </div>
      <Card>
        <div className="phase-heading-row">
          <div>
            <h2>Resumen financiero</h2>
            <p className="phase-muted">
              Cifras calculadas en Finanzas; CRC y USD se conservan separados.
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
                  <strong>
                    {formatMoney(currency.expenses, currency.currency)}
                  </strong>
                </p>
                <p>
                  Reembolsos recibidos{" "}
                  <strong>
                    {formatMoney(
                      currency.reimbursementsReceived,
                      currency.currency,
                    )}
                  </strong>
                </p>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="finance"
            message="Aún no hay movimientos para resumir."
          />
        )}
      </Card>
      <h2 className="dashboard-section">Accesos rápidos</h2>
      <ModuleTiles
        label="Módulos disponibles"
        tiles={dashboard.quickLinks.map((item) => ({
          to: item.href,
          label: item.label,
          icon: linkIcons[item.href] ?? "document",
        }))}
      />
      <p className="phase-muted">
        El panel no hace consultas automáticas a inteligencia artificial.
      </p>
    </div>
  );
}
