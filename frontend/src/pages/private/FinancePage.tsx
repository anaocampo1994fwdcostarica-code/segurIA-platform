import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  Button,
  FormField,
  Notice,
  StatusBadge,
} from "../../components/design-system";
import FinanceCharts from "../../components/finance/FinanceCharts";
import FinanceInsights from "../../components/insights/FinanceInsights";
import Icon from "../../components/private/Icon";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { AI_BADGE_LABEL } from "../../components/agents/catalog";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as claims from "../../services/claimsService";
import {
  claimStatusLabel,
  claimStatusTone,
} from "../../components/claims/claimLabels";
import * as insurance from "../../services/insuranceService";
import * as finance from "../../services/financeService";
import { useResource } from "../../hooks/useResource";
import { formatDate, formatMoney, localIsoDate } from "../../utils/format";
import "../../styles/finance-page.css";

type Currency = "CRC" | "USD";
type TabId = "movements" | "categories" | "insights";
type FinanceFilters = {
  from: string;
  to: string;
  currency: string;
  policyId: string;
};
type Movement =
  | {
      id: string;
      type: "claim";
      date: string;
      concept: string;
      paid: string | null;
      recovered: string;
      difference: string;
      currency: Currency;
      status: string;
      detail: claims.ClaimTracking | finance.Expense;
    }
  | {
      id: string;
      type: "expense";
      date: string;
      concept: string;
      paid: string;
      recovered: null;
      difference: null;
      currency: Currency;
      status: "Registrado";
      detail: claims.ClaimTracking | finance.Expense;
    };

const PAGE_SIZE = 8;
const EXPENSE_TYPE_LABELS: Record<finance.Expense["expenseType"], string> = {
  premium: "Prima pagada",
  deductible: "Deducible",
  copay: "Copago",
  out_of_pocket: "Gasto directo",
  other: "Otro gasto",
};
const TABS: Array<{ id: TabId; label: string }> = [
  { id: "movements", label: "Movimientos" },
  { id: "categories", label: "Detalle por categoría" },
  { id: "insights", label: "Resumen inteligente" },
];
const claimFilters = (filters: FinanceFilters): claims.ClaimFilters => ({
  ...(filters.from && { from: filters.from }),
  ...(filters.to && { to: filters.to }),
  ...(filters.currency && { currency: filters.currency as Currency }),
  ...(filters.policyId && { policyId: filters.policyId }),
});
const financeFilters = (filters: FinanceFilters) => ({
  ...(filters.from && { from: filters.from }),
  ...(filters.to && { to: filters.to }),
  ...(filters.currency && { currency: filters.currency as Currency }),
  ...(filters.policyId && { policyId: filters.policyId }),
});
const initialRange = (months: number) => {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);
  return { from: localIsoDate(from), to: localIsoDate(now) };
};
const sumDecimalStrings = (values: Array<string | null | undefined>) => {
  const minor = values.reduce((sum, value) => {
    if (!value || !/^\d+(\.\d{1,2})?$/.test(value)) return sum;
    const [whole, fraction = ""] = value.split(".");
    return sum + BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  }, 0n);
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
};
const statusTone = (
  status: string,
): "info" | "success" | "warning" | "error" => {
  const tone = claimStatusTone(status);
  if (tone === "success" || tone === "warning" || tone === "danger")
    return tone === "danger" ? "error" : tone;
  return "info";
};

function SummaryStrip({
  summary,
  currencies,
}: {
  summary: finance.FinanceSummary;
  currencies: Currency[];
}) {
  const metrics = [
    [
      "Gastos médicos pagados",
      (currency: Currency) => {
        const row = summary.claimSpend?.find(
          (item) => item.currency === currency,
        );
        return !row || (row.withoutProviderAmount ?? 0) > 0
          ? null
          : (row.providerPaid ?? null);
      },
    ],
    [
      "Reembolsos recibidos",
      (currency: Currency) =>
        summary.currencies.find((row) => row.currency === currency)
          ?.reimbursementsReceived ?? null,
    ],
    [
      "Aprobado pendiente de recibir",
      (currency: Currency) => {
        const row = summary.claimSpend?.find(
          (item) => item.currency === currency,
        );
        return !row || (row.approvedWithoutAmount ?? 0) > 0
          ? null
          : (row.approvedPending ?? null);
      },
    ],
    [
      "Gasto de bolsillo",
      (currency: Currency) => {
        if (!summary.claimSpendMonthly) return null;
        const rows =
          summary.claimSpendMonthly?.filter(
            (row) => row.currency === currency,
          ) ?? [];
        return rows.some((row) => row.outOfPocket === null)
          ? null
          : sumDecimalStrings(rows.map((row) => row.outOfPocket));
      },
    ],
  ] as const;
  return (
    <section className="finance-summary-strip" aria-label="Resumen de finanzas">
      {metrics.map(([label, getValue]) => (
        <div className="finance-summary-strip__item" key={label}>
          <span>{label}</span>
          <div className="finance-summary-strip__values">
            {currencies.length === 0 ? (
              <strong>—</strong>
            ) : (
              currencies.map((currency) => {
                const value = getValue(currency);
                return (
                  <strong key={currency}>
                    {value === null ? (
                      <span className="finance-unavailable">
                        Dato no disponible
                      </span>
                    ) : (
                      formatMoney(value, currency)
                    )}
                  </strong>
                );
              })
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export default function FinancePage() {
  const { authorized } = useAuth();
  const [period, setPeriod] = useState("6");
  const [filters, setFilters] = useState<FinanceFilters>(() => ({
    ...initialRange(6),
    currency: "",
    policyId: "",
  }));
  const [activeTab, setActiveTab] = useState<TabId>("movements");
  const [page, setPage] = useState(1);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<Movement | null>(
    null,
  );
  const registerTriggerRef = useRef<HTMLButtonElement>(null);
  const registerCloseRef = useRef<HTMLButtonElement>(null);
  const detailTriggerRef = useRef<HTMLButtonElement>(null);
  const detailCloseRef = useRef<HTMLButtonElement>(null);
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const summaryQuery = useCallback(
    (token: string) =>
      finance.getFinanceSummary(token, financeFilters(filters)),
    [filters],
  );
  const expensesQuery = useCallback(
    (token: string) => finance.listExpenses(token, financeFilters(filters)),
    [filters],
  );
  const claimsQuery = useCallback(
    (token: string) => claims.listClaims(token, claimFilters(filters)),
    [filters],
  );
  const policiesQuery = useCallback(
    (token: string) => insurance.listPolicies(token),
    [],
  );
  const summaryResource = useResource(
    summaryQuery,
    "No pudimos cargar el resumen financiero.",
  );
  const expensesResource = useResource(
    expensesQuery,
    "No pudimos cargar sus gastos.",
  );
  const claimsResource = useResource(
    claimsQuery,
    "No pudimos cargar los reembolsos.",
  );
  const policiesResource = useResource(
    policiesQuery,
    "No pudimos cargar sus pólizas.",
  );
  const summary = summaryResource.data?.summary;
  const policies = policiesResource.data?.policies ?? [];
  const currencies = useMemo(() => {
    const all = new Set<Currency>([
      ...(summary?.currencies.map((row) => row.currency) ?? []),
      ...(summary?.claimSpend?.map((row) => row.currency) ?? []),
      ...(summary?.claimSpendMonthly?.map((row) => row.currency) ?? []),
    ]);
    return filters.currency ? [filters.currency as Currency] : [...all].sort();
  }, [filters.currency, summary]);
  const movements = useMemo<Movement[]>(() => {
    const claimRows: Movement[] = (claimsResource.data?.claims ?? []).map(
      (claim) => ({
        id: `claim-${claim.id}`,
        type: "claim",
        date: claim.eventDate,
        concept: claim.careLabel || claim.title,
        paid:
          claim.finance.costSource === "provider"
            ? claim.finance.costOriginal
            : null,
        recovered: claim.amountReceived,
        difference: claim.finance.unrecovered,
        currency: claim.currency,
        status: claim.status,
        detail: claim,
      }),
    );
    const expenseRows: Movement[] = (expensesResource.data?.expenses ?? []).map(
      (expense) => ({
        id: `expense-${expense.id}`,
        type: "expense",
        date: expense.incurredOn,
        concept: expense.description,
        paid: expense.amount,
        recovered: null,
        difference: null,
        currency: expense.currency,
        status: "Registrado",
        detail: expense,
      }),
    );
    return [...claimRows, ...expenseRows].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
  }, [claimsResource.data, expensesResource.data]);
  const pageCount = Math.max(1, Math.ceil(movements.length / PAGE_SIZE));
  const visibleMovements = movements.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const selectedClaim =
    selectedMovement?.type === "claim"
      ? (selectedMovement.detail as claims.ClaimTracking)
      : null;
  const selectedExpense =
    selectedMovement?.type === "expense"
      ? (selectedMovement.detail as finance.Expense)
      : null;

  useEffect(() => {
    if (registerOpen) registerCloseRef.current?.focus();
  }, [registerOpen]);
  useEffect(() => {
    if (selectedMovement) detailCloseRef.current?.focus();
  }, [selectedMovement]);

  function updateFilters(
    next: FinanceFilters | ((previous: FinanceFilters) => FinanceFilters),
  ) {
    setPage(1);
    setFilters(next);
  }
  function changePeriod(value: string) {
    setPeriod(value);
    if (value !== "range")
      updateFilters((previous) => ({
        ...previous,
        ...initialRange(Number(value)),
      }));
  }
  function onTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? TABS.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) %
            TABS.length;
    setActiveTab(TABS[next]!.id);
    tabsRef.current[next]?.focus();
  }
  function restoreFocus(ref: RefObject<HTMLButtonElement | null>) {
    requestAnimationFrame(() => ref.current?.focus());
  }
  function handleDialogKeyDown(
    event: KeyboardEvent<HTMLElement>,
    close: () => void,
  ) {
    if (event.key === "Escape") close();
  }
  async function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          finance.createExpense({
            policyId: String(data.get("policyId") ?? "") || null,
            claimTrackingId: null,
            expenseType: String(
              data.get("expenseType"),
            ) as finance.Expense["expenseType"],
            description: String(data.get("description") ?? ""),
            amount: String(data.get("amount") ?? ""),
            currency: String(data.get("currency") ?? "CRC") as Currency,
            incurredOn: String(data.get("incurredOn") ?? ""),
          })(token),
        { safeToRepeat: false },
      );
      form.reset();
      setRegisterOpen(false);
      await Promise.all([summaryResource.reload(), expensesResource.reload()]);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos guardar el movimiento."));
    } finally {
      setBusy(false);
    }
  }
  function openDetail(movement: Movement, trigger: HTMLButtonElement) {
    detailTriggerRef.current = trigger;
    setSelectedMovement(movement);
  }

  return (
    <main className="finance-page">
      <header className="screen-header finance-page__header">
        <span className="screen-header__icon">
          <Icon name="finance" />
        </span>
        <div className="screen-header__copy">
          <div className="finance-page__title">
            <h1>Mis finanzas</h1>
            <span className="finance-ai-badge">{AI_BADGE_LABEL}</span>
          </div>
          <p>Analiza tus gastos, reembolsos y montos pendientes.</p>
        </div>
        <div className="screen-header__action">
          <button
            ref={registerTriggerRef}
            className="ds-button ds-button--primary ds-button--md"
            type="button"
            aria-label="Registrar gasto"
            onClick={() => setRegisterOpen(true)}
          >
            <Icon name="plusCircle" /> <span>+ Registrar gasto</span>
          </button>
        </div>
      </header>

      <form
        className="finance-filters"
        aria-label="Filtros financieros"
        onSubmit={(event) => event.preventDefault()}
      >
        <label>
          Período
          <select
            aria-label="Período"
            value={period}
            onChange={(event) => changePeriod(event.target.value)}
          >
            <option value="3">Últimos 3 meses</option>
            <option value="6">Últimos 6 meses</option>
            <option value="12">Últimos 12 meses</option>
            <option value="range">Rango personalizado</option>
          </select>
        </label>
        {period === "range" && (
          <>
            <FormField
              label="Desde"
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) =>
                updateFilters((previous) => ({
                  ...previous,
                  from: event.target.value,
                }))
              }
            />
            <FormField
              label="Hasta"
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(event) =>
                updateFilters((previous) => ({
                  ...previous,
                  to: event.target.value,
                }))
              }
            />
          </>
        )}
        <label>
          Póliza
          <select
            aria-label="Póliza"
            value={filters.policyId}
            onChange={(event) =>
              updateFilters((previous) => ({
                ...previous,
                policyId: event.target.value,
              }))
            }
          >
            <option value="">Todas las pólizas</option>
            {policies.map((policy) => (
              <option key={policy.id} value={policy.id}>
                {policyTypeLabel(policy.policyType)} ·{" "}
                {policy.policyNumberMasked}
              </option>
            ))}
          </select>
        </label>
        <label>
          Moneda
          <select
            aria-label="Moneda"
            value={filters.currency}
            onChange={(event) =>
              updateFilters((previous) => ({
                ...previous,
                currency: event.target.value,
              }))
            }
          >
            <option value="">CRC y USD, por separado</option>
            <option value="CRC">CRC (₡)</option>
            <option value="USD">USD ($)</option>
          </select>
        </label>
      </form>

      {summaryResource.error || !summary ? (
        <LoadState
          error={summaryResource.error}
          label="Cargando resumen financiero"
          onRetry={() => void summaryResource.reload()}
        />
      ) : (
        <>
          <SummaryStrip summary={summary} currencies={currencies} />
          {summary.claimSpendMonthly?.some(
            (row) => row.outOfPocket === null,
          ) && (
            <Notice tone="info">
              El gasto de bolsillo no está disponible para todos los trámites
              del período; no se estima una cifra parcial.
            </Notice>
          )}
          <FinanceCharts summary={summary} currencies={currencies} />
          <Notice tone="info">
            La API agrupa estos gastos por tipo de movimiento. No entrega el
            gasto agrupado por especialidad o servicio.
          </Notice>
        </>
      )}

      <div
        className="finance-tabs"
        role="tablist"
        aria-label="Secciones de finanzas"
      >
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabsRef.current[index] = element;
            }}
            id={`finance-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls={`finance-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section
        className="finance-tabpanel"
        role="tabpanel"
        id={`finance-panel-${activeTab}`}
        aria-labelledby={`finance-tab-${activeTab}`}
        tabIndex={0}
      >
        {activeTab === "movements" && (
          <>
            <div className="finance-section-heading">
              <h2>Movimientos</h2>
              <span>{movements.length} registros</span>
            </div>
            {(expensesResource.error || claimsResource.error) && (
              <LoadState
                error={expensesResource.error ?? claimsResource.error}
                label="Cargando movimientos"
                onRetry={() =>
                  void Promise.all([
                    expensesResource.reload(),
                    claimsResource.reload(),
                  ])
                }
              />
            )}
            {!expensesResource.data ||
            !claimsResource.data ? null : movements.length === 0 ? (
              <p className="finance-empty">
                No hay movimientos en el período seleccionado.
              </p>
            ) : (
              <>
                <div className="finance-table-wrap">
                  <table className="finance-movements-table">
                    <caption>
                      Movimientos financieros de su período seleccionado
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Fecha</th>
                        <th scope="col">Servicio / concepto</th>
                        <th scope="col">Monto pagado</th>
                        <th scope="col">Monto recuperado</th>
                        <th scope="col">Diferencia</th>
                        <th scope="col">Estado</th>
                        <th scope="col">
                          <span className="sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleMovements.map((movement) => (
                        <tr key={movement.id}>
                          <td>{formatDate(movement.date)}</td>
                          <th scope="row">{movement.concept}</th>
                          <td>
                            {movement.paid === null
                              ? "Dato no disponible"
                              : formatMoney(movement.paid, movement.currency)}
                          </td>
                          <td>
                            {movement.recovered === null
                              ? "—"
                              : formatMoney(
                                  movement.recovered,
                                  movement.currency,
                                )}
                          </td>
                          <td>
                            {movement.difference === null
                              ? "—"
                              : formatMoney(
                                  movement.difference,
                                  movement.currency,
                                )}
                          </td>
                          <td>
                            <StatusBadge
                              tone={
                                movement.type === "claim"
                                  ? statusTone(movement.status)
                                  : "info"
                              }
                            >
                              {movement.type === "claim"
                                ? claimStatusLabel(movement.status)
                                : movement.status}
                            </StatusBadge>
                          </td>
                          <td>
                            <button
                              className="finance-detail-link"
                              type="button"
                              aria-label={`Ver detalle de ${movement.concept}`}
                              onClick={(event) =>
                                openDetail(movement, event.currentTarget)
                              }
                            >
                              Ver detalle <Icon name="chevronRight" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <nav
                  className="finance-pagination"
                  aria-label="Paginación de movimientos"
                >
                  <span>
                    Mostrando {(page - 1) * PAGE_SIZE + 1} –{" "}
                    {Math.min(page * PAGE_SIZE, movements.length)} de{" "}
                    {movements.length} movimientos
                  </span>
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Página anterior"
                      disabled={page === 1}
                      onClick={() => setPage((value) => Math.max(1, value - 1))}
                    >
                      Anterior
                    </Button>
                    <span aria-current="page">
                      {page} / {pageCount}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Página siguiente"
                      disabled={page === pageCount}
                      onClick={() =>
                        setPage((value) => Math.min(pageCount, value + 1))
                      }
                    >
                      Siguiente
                    </Button>
                  </div>
                </nav>
              </>
            )}
          </>
        )}
        {activeTab === "categories" && summary && (
          <>
            <h2>Detalle por categoría</h2>
            <p className="finance-muted">
              La clasificación disponible corresponde al tipo de movimiento
              registrado (primas, deducibles, copagos, gastos directos y otros).
            </p>
            <FinanceCharts summary={summary} currencies={currencies} />
            {summary.balances?.length ? (
              <section className="finance-data-section">
                <h3>Saldos de reembolsos</h3>
                <p className="finance-muted">
                  Saldo pendiente = solicitado − recibido − no reconocido
                  (estimado), calculado trámite por trámite, sin negativos y
                  solo en trámites presentados.
                </p>
                {summary.balances
                  .filter(
                    (balance) =>
                      !filters.currency ||
                      balance.currency === filters.currency,
                  )
                  .map((balance) => (
                    <dl className="finance-balance-list" key={balance.currency}>
                      <dt>Moneda</dt>
                      <dd>{balance.currency}</dd>
                      <dt>Solicitado</dt>
                      <dd>
                        {formatMoney(balance.requested, balance.currency)}
                      </dd>
                      <dt>Recibido</dt>
                      <dd>{formatMoney(balance.received, balance.currency)}</dd>
                      <dt>No reconocido (estimado)</dt>
                      <dd>
                        {formatMoney(balance.unrecognized, balance.currency)}
                      </dd>
                      <dt>Saldo pendiente</dt>
                      <dd>
                        {formatMoney(balance.pendingBalance, balance.currency)}
                      </dd>
                      {balance.notPresented !== undefined && (
                        <>
                          <dt>Pendiente de presentar</dt>
                          <dd>
                            {formatMoney(
                              balance.notPresented,
                              balance.currency,
                            )}
                          </dd>
                        </>
                      )}
                    </dl>
                  ))}
              </section>
            ) : (
              <p className="finance-empty">
                La API no devolvió saldos de reembolsos para este período.
              </p>
            )}
            {summary.claimSpend?.some(
              (item) => item.approvedPending !== undefined,
            ) && (
              <section className="finance-data-section">
                <h3>Aprobado pendiente de pago</h3>
                <p className="finance-muted">
                  Aprobado pendiente de pago = aprobado − recibido, en trámites
                  aprobados.
                </p>
                {summary.claimSpend
                  .filter(
                    (item) =>
                      item.approvedPending !== undefined &&
                      (!filters.currency || item.currency === filters.currency),
                  )
                  .map((item) => (
                    <p key={item.currency}>
                      {item.currency}:{" "}
                      {formatMoney(item.approvedPending!, item.currency)}
                    </p>
                  ))}
              </section>
            )}
          </>
        )}
        {activeTab === "insights" && (
          <>
            <h2>Resumen inteligente</h2>
            <Notice tone="info">
              Esta explicación es orientativa y no sustituye la información
              oficial de su aseguradora. Las cifras las calcula SegurIA; la IA
              solo las explica.
            </Notice>
            <FinanceInsights filters={financeFilters(filters)} />
          </>
        )}
      </section>

      {registerOpen && (
        <div
          className="finance-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setRegisterOpen(false);
              restoreFocus(registerTriggerRef);
            }
          }}
        >
          <section
            className="finance-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finance-register-title"
            onKeyDown={(event) =>
              handleDialogKeyDown(event, () => {
                setRegisterOpen(false);
                restoreFocus(registerTriggerRef);
              })
            }
          >
            <button
              ref={registerCloseRef}
              type="button"
              className="finance-dialog__close"
              aria-label="Cerrar registro de gasto"
              onClick={() => {
                setRegisterOpen(false);
                restoreFocus(registerTriggerRef);
              }}
            >
              <Icon name="close" />
            </button>
            <h2 id="finance-register-title">Registrar un gasto</h2>
            {error && <Notice tone="error">{error}</Notice>}
            <form
              className="finance-register-form"
              onSubmit={(event) => void submitExpense(event)}
            >
              <label>
                Tipo
                <select name="expenseType" required>
                  <option value="premium">Prima pagada</option>
                  <option value="deductible">Deducible</option>
                  <option value="copay">Copago</option>
                  <option value="out_of_pocket">Gasto directo</option>
                  <option value="other">Otro gasto</option>
                </select>
              </label>
              <label>
                Póliza asociada
                <select name="policyId">
                  <option value="">Sin asociación</option>
                  {policies.map((policy) => (
                    <option key={policy.id} value={policy.id}>
                      {policyTypeLabel(policy.policyType)} ·{" "}
                      {policy.policyNumberMasked}
                    </option>
                  ))}
                </select>
              </label>
              {policiesResource.error && (
                <LoadState
                  error={policiesResource.error}
                  label="Cargando sus pólizas"
                  onRetry={() => void policiesResource.reload()}
                />
              )}
              <FormField
                label="Descripción"
                name="description"
                required
                maxLength={240}
              />
              <FormField
                label="Monto pagado"
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
              />
              <label>
                Moneda del gasto
                <select name="currency" required>
                  <option value="CRC">CRC (₡)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </label>
              <FormField
                label="Fecha del movimiento"
                name="incurredOn"
                type="date"
                required
                defaultValue={localIsoDate()}
              />
              <div className="finance-register-form__actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setRegisterOpen(false);
                    restoreFocus(registerTriggerRef);
                  }}
                >
                  Cancelar
                </Button>
                <Button type="submit" loading={busy}>
                  Registrar gasto
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedMovement && (
        <div
          className="finance-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedMovement(null);
              restoreFocus(detailTriggerRef);
            }
          }}
        >
          <section
            className="finance-dialog finance-dialog--detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finance-detail-title"
            onKeyDown={(event) =>
              handleDialogKeyDown(event, () => {
                setSelectedMovement(null);
                restoreFocus(detailTriggerRef);
              })
            }
          >
            <button
              ref={detailCloseRef}
              type="button"
              className="finance-dialog__close"
              aria-label="Cerrar detalle"
              onClick={() => {
                setSelectedMovement(null);
                restoreFocus(detailTriggerRef);
              }}
            >
              <Icon name="close" />
            </button>
            <h2 id="finance-detail-title">{selectedMovement.concept}</h2>
            <dl className="finance-detail-list">
              <dt>Fecha</dt>
              <dd>{formatDate(selectedMovement.date)}</dd>
              <dt>Moneda</dt>
              <dd>{selectedMovement.currency}</dd>
              {selectedClaim && (
                <>
                  <dt>Estado</dt>
                  <dd>
                    <StatusBadge tone={statusTone(selectedClaim.status)}>
                      {claimStatusLabel(selectedClaim.status)}
                    </StatusBadge>
                  </dd>
                  <dt>Proveedor</dt>
                  <dd>{selectedClaim.providerName || "Dato no disponible"}</dd>
                  <dt>Monto solicitado</dt>
                  <dd>
                    {formatMoney(
                      selectedClaim.amountRequested,
                      selectedClaim.currency,
                    )}
                  </dd>
                </>
              )}
              {selectedExpense && (
                <>
                  <dt>Tipo de movimiento</dt>
                  <dd>{EXPENSE_TYPE_LABELS[selectedExpense.expenseType]}</dd>
                  <dt>Asociación a reembolso</dt>
                  <dd>
                    {selectedExpense.claimTrackingId
                      ? "Vinculado a un reembolso"
                      : "Sin reembolso asociado en este registro"}
                  </dd>
                  <dt>Monto registrado</dt>
                  <dd>
                    {formatMoney(
                      selectedExpense.amount,
                      selectedExpense.currency,
                    )}
                  </dd>
                </>
              )}
            </dl>
          </section>
        </div>
      )}
    </main>
  );
}
