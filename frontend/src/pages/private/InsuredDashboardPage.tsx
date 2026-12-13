import { useOptionalAuth } from "../../auth/useAuth";
import ClaimsOverview from "../../components/dashboard/ClaimsOverview";
import FinanceOverview from "../../components/dashboard/FinanceOverview";
import PortalHero from "../../components/dashboard/PortalHero";
import StatCard from "../../components/dashboard/StatCard";
import LoadState from "../../components/intelligence/LoadState";
import { useResource } from "../../hooks/useResource";
import { getInsuredDashboard } from "../../services/dashboardService";

const UNAVAILABLE = "No disponible";

export default function InsuredDashboardPage() {
  const user = useOptionalAuth()?.user;
  const resource = useResource(
    getInsuredDashboard,
    "No pudimos cargar su resumen.",
  );
  const dashboard = resource.data?.dashboard;

  if (!dashboard)
    return (
      <div className="phase-page dashboard-page">
        <h1>Mi resumen</h1>
        <LoadState
          error={resource.error}
          label="Cargando su información"
          onRetry={() => void resource.reload()}
        />
      </div>
    );

  return (
    <div className="phase-page dashboard-page insured-dashboard">
      <PortalHero
        title={user?.fullName ? `Bienvenida, ${user.fullName}` : "Bienvenida"}
        lead="Consulte un resumen de sus seguros, documentos, reembolsos y gastos."
        showGreeting={false}
      />
      <section
        className="stat-grid insured-dashboard__stats"
        aria-label="Sus pólizas, documentos y reembolsos"
      >
        <StatCard
          icon="policy"
          label="Pólizas activas"
          value={dashboard.policies.active}
          hint={`De ${dashboard.policies.total} pólizas registradas`}
          to="/asegurado/polizas"
          linkLabel="Ver mis pólizas"
        />
        <StatCard
          icon="folder"
          label="Mis documentos"
          value={dashboard.library?.total ?? UNAVAILABLE}
          hint="Documentos guardados"
          to="/asegurado/documentos"
          linkLabel="Ver mis documentos"
        />
        <StatCard
          icon="refund"
          label="Mis reembolsos"
          value={dashboard.claimsOverview?.total ?? UNAVAILABLE}
          hint="Trámites registrados"
          to="/asegurado/reembolsos"
          linkLabel="Ver mis reembolsos"
        />
      </section>
      <ClaimsOverview overview={dashboard.claimsOverview} />
      <FinanceOverview finance={dashboard.finance} />
    </div>
  );
}
