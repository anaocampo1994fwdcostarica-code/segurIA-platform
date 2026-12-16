import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useOptionalAuth } from "../../auth/useAuth";
import { claimGroupPath } from "../../components/claims/claimGroups";
import { APPROVED_PENDING_FORMULA } from "../../components/claims/claimLabels";
import ActivePolicies from "../../components/dashboard/ActivePolicies";
import ClaimStatusPanel from "../../components/dashboard/ClaimStatusPanel";
import RecentClaims from "../../components/dashboard/RecentClaims";
import TrendPanel from "../../components/dashboard/TrendPanel";
import { Card, ScreenHeader } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import Icon, { type IconName } from "../../components/private/Icon";
import { useResource } from "../../hooks/useResource";
import {
  getInsuredDashboard,
  type InsuredDashboard,
} from "../../services/dashboardService";
import { formatMoney } from "../../utils/format";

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
        <ScreenHeader title="Mi resumen" />
        <LoadState
          error={resource.error}
          label="Cargando su información"
          onRetry={() => void resource.reload()}
        />
      </div>
    );

  return (
    <div className="phase-page dashboard-page insured-dashboard">
      <ScreenHeader
        title={
          user?.fullName ? `¡Bienvenida, ${user.fullName}!` : "¡Bienvenida!"
        }
        description="Conozca el estado de sus seguros, gastos y reembolsos en un solo lugar."
        icon={<Icon name="policy" />}
      />
      <Indicators dashboard={dashboard} />
      <div className="dash-row dash-row--charts">
        <TrendPanel finance={dashboard.finance} />
        <ClaimStatusPanel overview={dashboard.claimsOverview} />
      </div>
      <div className="dash-row dash-row--lists">
        <ActivePolicies policies={dashboard.policies.activeList} />
        <RecentClaims claims={dashboard.claims?.recent} />
        <Card className="dash-chat" aria-labelledby="dash-chat-title">
          <Icon name="copilot" />
          <h2 id="dash-chat-title">SeguroChat</h2>
          <p>¿Tiene dudas sobre sus seguros?</p>
          <Link to="/asegurado/copilot">
            Consultar ahora <Icon name="arrow" />
          </Link>
        </Card>
      </div>
    </div>
  );
}

interface Money {
  currency: "CRC" | "USD";
  value: string;
}

/**
 * Un importe por moneda. `undefined` = dato desconocido («No disponible»);
 * sin filas = cero conocido.
 */
function Amounts({ rows }: { rows: Money[] | undefined }) {
  if (!rows)
    return <p className="dash-kpi__value dash-kpi__unknown">No disponible</p>;
  const shown = rows.length ? rows : [{ currency: "CRC", value: "0.00" }];
  return (
    <p className="dash-kpi__value">
      {shown.map((row) => (
        <span key={row.currency}>{formatMoney(row.value, row.currency)}</span>
      ))}
    </p>
  );
}

function Indicator({
  icon,
  label,
  to,
  linkLabel,
  note,
  children,
}: {
  icon: IconName;
  label: string;
  to: string;
  linkLabel: string;
  note?: string | undefined;
  children: ReactNode;
}) {
  return (
    <li className="dash-kpi">
      <span className="icon-badge">
        <Icon name={icon} />
      </span>
      <div>
        <h2>{label}</h2>
        {children}
        {note && <p className="dash-note">{note}</p>}
        <Link className="dash-link" to={to}>
          {linkLabel} <Icon name="arrow" />
        </Link>
      </div>
    </li>
  );
}

function Indicators({ dashboard }: { dashboard: InsuredDashboard }) {
  const spend = dashboard.finance?.claimSpend;
  const personal = dashboard.finance?.currencies;
  const amounts = (key: "providerPaid" | "approvedPending") =>
    spend?.every((row) => row[key] !== undefined)
      ? spend.map((row) => ({ currency: row.currency, value: row[key]! }))
      : undefined;
  const received =
    spend &&
    personal?.filter(
      (row) =>
        /[1-9]/.test(row.reimbursementsReceived) ||
        spend.some((claim) => claim.currency === row.currency),
    );
  const count = (key: "withoutProviderAmount" | "approvedWithoutAmount") =>
    spend?.reduce((total, row) => total + (row[key] ?? 0), 0) ?? 0;
  const withoutProvider = count("withoutProviderAmount");
  const withoutAmount = count("approvedWithoutAmount");
  const documents =
    dashboard.library === undefined
      ? undefined
      : dashboard.library.total + (dashboard.library.policyDocuments ?? 0);

  return (
    <ul className="dash-kpis" aria-label="Indicadores principales">
      <Indicator
        icon="policy"
        label="Pólizas activas"
        to="/asegurado/polizas#mis-polizas"
        linkLabel="Ver mis pólizas"
        note={
          documents === undefined
            ? undefined
            : `${documents} ${documents === 1 ? "documento guardado" : "documentos guardados"}`
        }
      >
        <p className="dash-kpi__value">{dashboard.policies.active}</p>
      </Indicator>
      <Indicator
        icon="folder"
        label="Gastos médicos registrados"
        to="/asegurado/finanzas"
        linkLabel="Ver mis finanzas"
        note={
          withoutProvider > 0
            ? `En ${withoutProvider} trámite(s) se usa lo solicitado: falta lo pagado.`
            : undefined
        }
      >
        <Amounts rows={amounts("providerPaid")} />
      </Indicator>
      <Indicator
        icon="check"
        label="Reembolsos recibidos"
        to="/asegurado/reembolsos"
        linkLabel="Ver mis reembolsos"
      >
        <Amounts
          rows={received?.map((row) => ({
            currency: row.currency,
            value: row.reimbursementsReceived,
          }))}
        />
      </Indicator>
      <Indicator
        icon="clock"
        label="Aprobado pendiente de pago"
        to={claimGroupPath("aprobados-pendientes")}
        linkLabel="Consultar pendientes"
        note={
          withoutAmount > 0
            ? `${withoutAmount} aprobado(s) sin monto anotado.`
            : undefined
        }
      >
        <Amounts rows={amounts("approvedPending")} />
        <span className="dash-kpi__info">
          <button
            type="button"
            aria-label="Cómo se calcula el aprobado pendiente de pago"
            aria-describedby="approved-pending-help"
          >
            ⓘ
          </button>
          <span id="approved-pending-help" role="tooltip">
            {APPROVED_PENDING_FORMULA}
          </span>
        </span>
      </Indicator>
    </ul>
  );
}
