import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useOptionalAuth } from "../../auth/useAuth";
import EmptyState from "../../components/dashboard/EmptyState";
import ModuleTiles from "../../components/dashboard/ModuleTiles";
import PortalHero from "../../components/dashboard/PortalHero";
import StatCard from "../../components/dashboard/StatCard";
import { Alert, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { claimStatusLabel } from "../../components/claims/claimLabels";
import FinanceInsights from "../../components/insights/FinanceInsights";
import Icon, { type IconName } from "../../components/private/Icon";
import { useResource } from "../../hooks/useResource";
import { listClaims } from "../../services/claimsService";
import { getInsuredDashboard } from "../../services/dashboardService";
import * as finance from "../../services/financeService";
import { formatDate, formatMoney, localIsoDate } from "../../utils/format";

const policyNames: Record<string, string> = {
  medical: "Seguro médico",
  auto: "Seguro de automóvil",
  life: "Seguro de vida",
  travel: "Seguro de viaje",
  home: "Seguro de hogar",
};
const linkIcons: Record<string, IconName> = {
  "/asegurado/polizas": "policy",
  "/asegurado/beneficios": "product",
  "/asegurado/estimar-costos": "finance",
  "/asegurado/preanalisis": "document",
  "/asegurado/reembolsos": "refund",
  "/asegurado/finanzas": "finance",
  "/asegurado/copilot": "copilot",
  "/asegurado/asistencia": "assistance",
};
type Period = "month" | "year" | "all";
const toMinor = (amount: string | null | undefined) => {
  if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount)) return 0;
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};
const fromMinor = (amount: number) =>
  `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, "0")}`;

function periodRange(period: Period, today: string) {
  if (period === "all") return { from: "", to: "" };
  if (period === "year")
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export default function InsuredDashboardPage() {
  const user = useOptionalAuth()?.user;
  const [period, setPeriod] = useState<Period>("year");
  const [today] = useState(localIsoDate);
  const range = useMemo(() => periodRange(period, today), [period, today]);
  const load = useCallback((token: string) => getInsuredDashboard(token), []);
  const loadFinance = useCallback(
    (token: string) => finance.getFinanceSummary(token, range),
    [range],
  );
  const loadExpenses = useCallback(
    (token: string) => finance.listExpenses(token, range),
    [range],
  );
  const loadClaims = useCallback((token: string) => listClaims(token), []);
  const resource = useResource(load, "No pudimos cargar su resumen.");
  const financeResource = useResource(
    loadFinance,
    "No pudimos cargar sus finanzas.",
  );
  const expensesResource = useResource(
    loadExpenses,
    "No pudimos revisar los gastos asociados.",
  );
  const claimsResource = useResource(
    loadClaims,
    "No pudimos consultar sus trámites.",
  );
  const dashboard = resource.data?.dashboard;
  const summary = financeResource.data?.summary;
  const expenses = expensesResource.data?.expenses;
  const claims = claimsResource.data?.claims;
  const linkedExpenses = useMemo(() => {
    if (
      !expenses ||
      !claims ||
      period !== "all" ||
      expenses.length >= 200 ||
      claims.length >= 200
    )
      return null;
    const claimById = new Map(claims.map((claim) => [claim.id, claim]));
    const byClaim = new Map<
      string,
      { currency: string; expenses: number; received: number }
    >();
    for (const expense of expenses) {
      if (!expense.claimTrackingId) return null;
      const claim = claimById.get(expense.claimTrackingId);
      if (!claim || claim.currency !== expense.currency) return null;
      const current = byClaim.get(claim.id) ?? {
        currency: claim.currency,
        expenses: 0,
        received: toMinor(claim.amountReceived),
      };
      current.expenses += toMinor(expense.amount);
      byClaim.set(claim.id, current);
    }
    const totals = new Map<string, number>();
    for (const row of byClaim.values())
      totals.set(
        row.currency,
        (totals.get(row.currency) ?? 0) +
          Math.max(0, row.expenses - row.received),
      );
    return totals;
  }, [expenses, claims, period]);

  const periodClaims = (claims ?? []).filter(
    (claim) =>
      (!range.from || claim.eventDate >= range.from) &&
      (!range.to || claim.eventDate <= range.to),
  );
  const paidOrWaiting = (currency: string) =>
    periodClaims.filter(
      (claim) =>
        claim.currency === currency &&
        [
          "submitted",
          "in_review",
          "information_required",
          "approved",
          "partially_approved",
        ].includes(claim.status),
    );
  const preauthSupported = false;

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
        eyebrow="Portal del asegurado"
        title={user?.fullName ? `Bienvenida, ${user.fullName}` : "Mi resumen"}
        lead="Consulte sus pólizas, beneficios, trámites y gastos en un solo lugar."
        showGreeting={false}
      />
      {resource.error && <Alert tone="error">{resource.error}</Alert>}

      <section
        className="stat-grid insured-dashboard__stats"
        aria-label="Resumen de sus productos y trámites"
      >
        <StatCard
          icon="policy"
          label="Pólizas activas"
          value={dashboard.policies.active}
          hint={`De ${dashboard.policies.total} pólizas registradas`}
          to="/asegurado/polizas"
          linkLabel="Ver mis pólizas"
          compact
        />
        <StatCard
          icon="folder"
          label="Mis documentos"
          value={dashboard.documents.total}
          hint="Documentos guardados"
          to="/asegurado/documentos"
          linkLabel="Ver mis documentos"
          compact
        />
        <StatCard
          icon="refund"
          label="Mis reembolsos"
          value={dashboard.claims.total}
          hint="Trámites registrados"
          to="/asegurado/reembolsos"
          linkLabel="Ver mis reembolsos"
          compact
        />
        <StatCard
          icon="document"
          label="Pólizas por revisar"
          value={dashboard.policies.pendingAnalysis}
          hint="Análisis pendientes de revisión"
          to="/asegurado/polizas"
          linkLabel="Revisar mis pólizas"
          compact
        />
      </section>

      <div className="dashboard-columns insured-dashboard__operations">
        <Card>
          <h2>Vencimiento de pólizas</h2>
          <p className="phase-muted">
            Consulte cuándo vencen sus seguros para anticipar su renovación y
            evitar quedarse sin cobertura.
          </p>
          {dashboard.policies.total === 0 ? (
            <EmptyState
              icon="policy"
              message="Aún no tiene pólizas registradas."
            />
          ) : dashboard.policies.upcomingRenewals.length ? (
            <ul className="dashboard-list">
              {dashboard.policies.upcomingRenewals.map((item) => (
                <li className="insured-dashboard__item" key={item.id}>
                  <div>
                    <strong className="insured-dashboard__policy-name">
                      <span className="icon-badge"><Icon name="policy" /></span>
                      {policyNames[item.policyType] ?? "Póliza"}
                    </strong>
                    <span>{item.insurerName ?? "Aseguradora no indicada"}</span>
                    <span>
                      <b>Fecha de vencimiento:</b>{" "}
                      {formatDate(item.renewalDate)}
                    </span>
                    <span>
                      {item.daysRemaining === 0
                        ? "Vence hoy"
                        : `${item.daysRemaining} días restantes`}{" "}
                      · Vigente
                    </span>
                  </div>
                  <Link to={`/asegurado/polizas/${item.id}`}>
                    Consultar póliza
                  </Link>
                </li>
              ))}
            </ul>
          ) : dashboard.policies.missingRenewalDate > 0 ? (
            <p role="status">
              No hay pólizas activas con vencimiento próximo registrado.{" "}
              {dashboard.policies.missingRenewalDate} póliza(s) activa(s) no
              tienen fecha de vencimiento disponible.
            </p>
          ) : (
            <p role="status">
              No hay pólizas activas que venzan en los próximos 30 días.
            </p>
          )}
        </Card>

        <Card>
          <h2>Trámites y gestiones pendientes</h2>
          <p className="phase-muted">
            Consulte las acciones que debe realizar para continuar con sus
            solicitudes y trámites de seguros.
          </p>
          <div className="insured-dashboard__actions">
            <ActionGroup
              icon="document"
              title="Presentar documentación pendiente"
              description="Complete los documentos requeridos para sus trámites."
              items={(dashboard.claims.pendingRequirements ?? []).map(
                (item) => ({
                  id: item.requirementId,
                  title: `${item.claimTitle}: ${item.title}`,
                  status: claimStatusLabel(item.claimStatus),
                }),
              )}
            />
            <ActionGroup
              icon="refund"
              title="Consultar el estado de un reembolso"
              description="Revise el avance de sus solicitudes y seguimientos registrados."
              items={(dashboard.claims.activeFollowUps ?? []).map((item) => ({
                id: item.id,
                title: item.title,
                status: claimStatusLabel(item.status),
                date: item.nextDeadline,
              }))}
            />
            <section className="insured-dashboard__action">
              <span className="icon-badge"><Icon name="document" /></span>
              <div className="insured-dashboard__action-content">
                <h3>Dar seguimiento a una preautorización</h3>
                <p>Consulte las gestiones previas a un procedimiento médico.</p>
              {preauthSupported ? (
                <Link to="/asegurado/reembolsos">Consultar gestiones</Link>
              ) : (
                <p className="phase-muted">
                  Esta gestión aún no cuenta con seguimiento en el sistema.
                </p>
              )}
              </div>
              <Icon name="arrow" />
            </section>
            <ActionGroup
              icon="document"
              title="Revisar solicitudes de información adicional"
              description="Consulte si necesita aportar información complementaria."
              items={(dashboard.claims.informationRequired ?? []).map(
                (item) => ({
                  id: item.id,
                  title: item.title,
                  status: claimStatusLabel(item.status),
                  date: item.nextDeadline,
                }),
              )}
            />
            <ActionGroup
              icon="refund"
              title="Confirmar si recibió un reembolso"
              description="Registre la recepción del dinero correspondiente a sus reembolsos."
              items={(dashboard.claims.receiptsToConfirm ?? []).map((item) => ({
                id: item.id,
                title: item.title,
                status: `${claimStatusLabel(item.status)} · ${formatMoney(item.amountApproved ?? "0", item.currency)} aprobados; ${formatMoney(item.amountReceived, item.currency)} recibidos`,
              }))}
            />
          </div>
          <p className="phase-muted">
            En cada trámite puede consultar la orientación disponible y los
            requisitos guardados.
          </p>
        </Card>
      </div>

      <Card>
        <div className="phase-heading-row insured-dashboard__finance-heading">
          <div>
            <h2>Mi resumen financiero</h2>
            <p className="phase-muted">
              Conozca cuánto ha gastado en servicios médicos, cuánto dinero ha
              recuperado y cuánto ha asumido personalmente.
            </p>
          </div>
          <label>
            Período{" "}
            <select
              value={period}
              onChange={(event) => setPeriod(event.target.value as Period)}
            >
              <option value="month">Este mes</option>
              <option value="year">Este año</option>
              <option value="all">Todo el historial</option>
            </select>
          </label>
        </div>
        {financeResource.error ? (
          <LoadState
            error={financeResource.error}
            label="Cargando sus finanzas"
            onRetry={() => void financeResource.reload()}
          />
        ) : !summary ? (
          <p role="status">Cargando sus movimientos financieros…</p>
        ) : summary.currencies.length ? (
          <div className="insured-dashboard__finance-grid">
            {summary.currencies.map((item) => {
              const claimsInCurrency = paidOrWaiting(item.currency);
              const requested = claimsInCurrency
                .filter((claim) =>
                  ["submitted", "in_review", "information_required"].includes(
                    claim.status,
                  ),
                )
                .reduce(
                  (sum, claim) => sum + toMinor(claim.amountRequested),
                  0,
                );
              const approvedUnpaid = claimsInCurrency
                .filter((claim) =>
                  ["approved", "partially_approved"].includes(claim.status),
                )
                .reduce(
                  (sum, claim) =>
                    sum +
                    Math.max(
                      0,
                      toMinor(claim.amountApproved) -
                        toMinor(claim.amountReceived),
                    ),
                  0,
                );
              const personallyPaid = linkedExpenses?.get(item.currency);
              return (
                <div
                  className="insured-dashboard__finance-currency"
                  key={item.currency}
                >
                  <h3 className="insured-dashboard__currency-title">
                    {item.currency}
                  </h3>
                  <section className="insured-dashboard__finance-card">
                    <span className="icon-badge">
                      <Icon name="finance" />
                    </span>
                    <h3>Gastos registrados</h3>
                    <strong>{formatMoney(item.expenses, item.currency)}</strong>
                    <p>
                      Total de gastos registrados durante el período
                      seleccionado.
                    </p>
                  </section>
                  <section className="insured-dashboard__finance-card">
                    <span className="icon-badge">
                      <Icon name="refund" />
                    </span>
                    <h3>Reembolsos recibidos</h3>
                    <strong>
                      {formatMoney(item.reimbursementsReceived, item.currency)}
                    </strong>
                    <p>Dinero que usted confirmó haber recibido.</p>
                  </section>
                  <section className="insured-dashboard__finance-card">
                    <span className="icon-badge">
                      <Icon name="finance" />
                    </span>
                    <h3>Reembolsos pendientes</h3>
                    <strong>
                      {formatMoney(
                        fromMinor(requested + approvedUnpaid),
                        item.currency,
                      )}
                    </strong>
                    <p>
                      Solicitados:{" "}
                      {formatMoney(fromMinor(requested), item.currency)} ·
                      Aprobados pendientes de pago:{" "}
                      {formatMoney(fromMinor(approvedUnpaid), item.currency)}.
                      Los montos solicitados no garantizan un pago.
                    </p>
                  </section>
                  <section className="insured-dashboard__finance-card">
                    <span className="icon-badge">
                      <Icon name="finance" />
                    </span>
                    <h3>Gastos asumidos personalmente</h3>
                    {personallyPaid === undefined || !expenses?.length ? (
                      <p role="status">
                        No disponible: faltan gastos asociados a sus trámites
                        para relacionarlos con los reembolsos.
                      </p>
                    ) : (
                      <>
                        <strong>
                          {formatMoney(
                            fromMinor(personallyPaid),
                            item.currency,
                          )}
                        </strong>
                        <p>
                          Solo gastos vinculados a trámites y reembolsos
                          recibidos asociados.
                        </p>
                      </>
                    )}
                  </section>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon="finance"
            message="No hay movimientos financieros en el período seleccionado."
          />
        )}
        {summary?.currencies.length ? (
          <div className="insured-dashboard__finance-footer">
            <span>
              Moneda: {summary.currencies.map((item) => item.currency === "CRC"
                ? "colones costarricenses (CRC)"
                : item.currency).join(" · ")}
            </span>
            <Link
              className="ds-button ds-button--secondary"
              to="/asegurado/finanzas"
            >
              Consultar mis finanzas
            </Link>
          </div>
        ) : null}
      </Card>
      <section aria-labelledby="insured-quick-links-title">
        <h2 className="dashboard-section" id="insured-quick-links-title">
          Accesos rápidos
        </h2>
        <p className="phase-muted">
          Acceda directamente a las principales funcionalidades de sus seguros.
        </p>
        <ModuleTiles
          label="Accesos rápidos"
          tiles={dashboard.quickLinks.map((item) => ({
            to: item.href,
            label: item.label,
            icon: linkIcons[item.href] ?? "document",
          }))}
        />
      </section>

      <details className="insured-dashboard__insights">
        <summary>Observaciones financieras guardadas</summary>
        <p className="phase-muted">
          Consulte observaciones guardadas sobre sus movimientos. Puede
          solicitar una nueva explicación cuando lo necesite.
        </p>
        <FinanceInsights
          filters={{ from: range.from || undefined, to: range.to || undefined }}
        />
      </details>
    </div>
  );
}

function ActionGroup({
  icon,
  title,
  description,
  items,
}: {
  icon: IconName;
  title: string;
  description: string;
  items: Array<{
    id: string;
    title: string;
    status: string;
    date?: string | null;
  }>;
}) {
  return (
    <section className="insured-dashboard__action">
      <span className="icon-badge"><Icon name={icon} /></span>
      <div className="insured-dashboard__action-content">
      <h3>{title}</h3>
      <p>{description}</p>
      {items.length ? (
        <ul className="insured-dashboard__action-list">
          {items.map((item) => (
            <li key={item.id}>
              <Link to="/asegurado/reembolsos">{item.title}</Link>
              <span>
                {item.status}
                {item.date
                  ? ` · Fecha de seguimiento: ${formatDate(item.date)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      </div>
      <Icon name="arrow" />
    </section>
  );
}
