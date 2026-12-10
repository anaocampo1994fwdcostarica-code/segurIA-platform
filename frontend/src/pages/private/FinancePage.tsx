import ExpenseCategories from "../../components/dashboard/ExpenseCategories";
import { useCallback, useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import FinanceInsights from "../../components/insights/FinanceInsights";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import * as finance from "../../services/financeService";
import { useResource } from "../../hooks/useResource";
import { formatDate, formatMoney, localIsoDate } from "../../utils/format";

const labels: Record<finance.Expense["expenseType"], string> = {
  premium: "Prima pagada",
  deductible: "Deducible",
  copay: "Copago",
  out_of_pocket: "Gasto directo",
  other: "Otro gasto",
};
const monthName = (value: string) =>
  new Intl.DateTimeFormat("es-CR", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}-01T00:00:00Z`));

/** Solo se envían los filtros con valor. */
function toQuery(filters: {
  from: string;
  to: string;
  currency: string;
  expenseType: string;
}) {
  return {
    ...(filters.from && { from: filters.from }),
    ...(filters.to && { to: filters.to }),
    ...(filters.currency && { currency: filters.currency as "CRC" | "USD" }),
    ...(filters.expenseType && {
      expenseType: filters.expenseType as finance.Expense["expenseType"],
    }),
  };
}

export default function FinancePage() {
  const { authorized } = useAuth();
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    currency: "",
    expenseType: "",
  });
  const [error, setError] = useState<string | null>(null);
  const changeFilters = setFilters;
  const [busy, setBusy] = useState(false);
  const loadSummary = useCallback(
    (token: string) => finance.getFinanceSummary(token, toQuery(filters)),
    [filters],
  );
  const loadExpenses = useCallback(
    (token: string) => finance.listExpenses(token, toQuery(filters)),
    [filters],
  );
  const loadPolicies = useCallback(
    (token: string) => insurance.listPolicies(token),
    [],
  );
  const summaryResource = useResource(
    loadSummary,
    "No pudimos cargar sus finanzas.",
  );
  const expensesResource = useResource(
    loadExpenses,
    "No pudimos cargar sus movimientos.",
  );
  const policiesResource = useResource(
    loadPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const summary = summaryResource.data?.summary;
  const movements = expensesResource.data?.expenses;
  const policies = policiesResource.data?.policies ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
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
            currency: String(data.get("currency") ?? "CRC") as "CRC" | "USD",
            incurredOn: String(data.get("incurredOn") ?? ""),
          })(token),
        { safeToRepeat: false },
      );
      form.reset();
      await Promise.all([summaryResource.reload(), expensesResource.reload()]);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos guardar el movimiento."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Su espacio de asegurado</p>
      <h1>Finanzas</h1>
      <p>
        Registre pagos de primas y otros gastos. Los reembolsos se contabilizan
        desde los abonos de cada seguimiento y no se vuelven a sumar como gasto.
        CRC y USD se presentan por separado.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Registrar un gasto</h2>
        <form className="phase-form" onSubmit={(event) => void submit(event)}>
          <label>
            Tipo
            <select name="expenseType" required>
              {Object.entries(labels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Póliza asociada
            <select name="policyId">
              <option value="">Sin asociación</option>
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {policyTypeLabel(p.policyType)} · {p.policyNumberMasked}
                </option>
              ))}
            </select>
          </label>
          {policiesResource.error && (
            <div className="phase-form__wide">
              <LoadState
                error={policiesResource.error}
                label="Cargando sus pólizas"
                onRetry={() => void policiesResource.reload()}
              />
            </div>
          )}
          <FormField
            label="Descripción"
            placeholder="Ej. Prima mensual del seguro médico"
            name="description"
            required
            maxLength={240}
          />
          <FormField
            label="Monto pagado"
            placeholder="Ej. 45000"
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
          />
          <label>
            Moneda
            <select name="currency" required>
              <option value="CRC">Colones costarricenses (CRC)</option>
              <option value="USD">Dólares estadounidenses (USD)</option>
            </select>
          </label>
          <FormField
            label="Fecha del movimiento"
            name="incurredOn"
            type="date"
            required
            defaultValue={localIsoDate()}
          />
          <div className="phase-form__wide">
            <Button type="submit" loading={busy}>
              Registrar pago
            </Button>
          </div>
        </form>
      </Card>
      <Card>
        <div className="phase-heading-row">
          <h2>Resumen financiero</h2>
        </div>
        <div className="phase-filters">
          <FormField
            label="Desde"
            type="date"
            value={filters.from}
            onChange={(e) =>
              changeFilters({ ...filters, from: e.target.value })
            }
          />
          <FormField
            label="Hasta"
            type="date"
            value={filters.to}
            onChange={(e) => changeFilters({ ...filters, to: e.target.value })}
          />
          <label>
            Moneda
            <select
              value={filters.currency}
              onChange={(e) =>
                changeFilters({ ...filters, currency: e.target.value })
              }
            >
              <option value="">Todas, separadas</option>
              <option value="CRC">CRC</option>
              <option value="USD">USD</option>
            </select>
          </label>
          <label>
            Categoría
            <select
              value={filters.expenseType}
              onChange={(e) =>
                changeFilters({ ...filters, expenseType: e.target.value })
              }
            >
              <option value="">Todas</option>
              {Object.entries(labels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(summaryResource.error || !summary) && (
          <LoadState
            error={summaryResource.error}
            label="Calculando resumen financiero"
            onRetry={() => void summaryResource.reload()}
          />
        )}
        {!summary ? null : summary.currencies.length === 0 ? (
          <p>No hay movimientos en el período seleccionado.</p>
        ) : (
          <div className="phase-currency-grid">
            {summary.currencies.map((item) => (
              <section className="phase-currency" key={item.currency}>
                <h3>{item.currency}</h3>
                <dl>
                  <div>
                    <dt>Gastos registrados</dt>
                    <dd>{formatMoney(item.expenses, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Primas pagadas</dt>
                    <dd>{formatMoney(item.premiums, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Deducibles</dt>
                    <dd>{formatMoney(item.deductible, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Copagos</dt>
                    <dd>{formatMoney(item.copay, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Gasto directo</dt>
                    <dd>{formatMoney(item.outOfPocket, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Otros gastos</dt>
                    <dd>{formatMoney(item.other, item.currency)}</dd>
                  </div>
                  <div>
                    <dt>Reembolsos recibidos</dt>
                    <dd>
                      {formatMoney(item.reimbursementsReceived, item.currency)}
                    </dd>
                  </div>
                </dl>
              </section>
            ))}
          </div>
        )}
        {summary && <ExpenseCategories summary={summary} />}
        {summary?.monthly.length ? (
          <section>
            <h3>Movimientos por mes y moneda</h3>
            <div
              className="phase-chart"
              aria-label="Comparación mensual de gastos y reembolsos; las monedas se mantienen separadas"
            >
              {summary.monthly.map((month) => {
                const sameCurrency = summary.monthly.filter(
                  (row) => row.currency === month.currency,
                );
                const maxExpense = Math.max(
                  0,
                  ...sameCurrency.flatMap((row) => [
                    Number(row.expenses),
                    Number(row.reimbursementsReceived),
                  ]),
                );
                const maxRefund = maxExpense;
                const expenseWidth = maxExpense
                  ? (Number(month.expenses) / maxExpense) * 100
                  : 0;
                const refundWidth = maxRefund
                  ? (Number(month.reimbursementsReceived) / maxRefund) * 100
                  : 0;
                return (
                  <div
                    className="phase-chart__row"
                    key={`${month.month}-${month.currency}`}
                  >
                    <span>
                      {monthName(month.month)} · {month.currency}
                    </span>
                    <span
                      className="phase-chart__bar"
                      role="img"
                      aria-label={`Gastos ${formatMoney(month.expenses, month.currency)}`}
                      style={{ width: `${expenseWidth}%` }}
                    />{" "}
                    <span>
                      Gastos {formatMoney(month.expenses, month.currency)}
                    </span>
                    <span
                      className="phase-chart__bar phase-chart__bar--refund"
                      role="img"
                      aria-label={`Recibido ${formatMoney(month.reimbursementsReceived, month.currency)}`}
                      style={{ width: `${refundWidth}%` }}
                    />
                    <span>
                      Recibido{" "}
                      {formatMoney(
                        month.reimbursementsReceived,
                        month.currency,
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}
        <p className="phase-muted">
          Los gastos proceden de sus registros y los reembolsos de los abonos
          recibidos; cada moneda se calcula por separado.
        </p>
        <h2>Observaciones sobre sus finanzas</h2>
        <p>
          Explican la distribución de sus gastos y reembolsos del período
          seleccionado. Las cifras las calcula SegurIA con sus registros.
        </p>
        <FinanceInsights
          filters={{
            ...(filters.from && { from: filters.from }),
            ...(filters.to && { to: filters.to }),
            ...(filters.currency && {
              currency: filters.currency as "CRC" | "USD",
            }),
          }}
        />
      </Card>
      <Card>
        <h2>Historial de gastos pagados</h2>
        {(expensesResource.error || !movements) && (
          <LoadState
            error={expensesResource.error}
            label="Cargando movimientos"
            onRetry={() => void expensesResource.reload()}
          />
        )}
        {!movements ? null : movements.length === 0 ? (
          <p>No hay gastos pagados registrados.</p>
        ) : (
          <div className="phase-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Categoría</th>
                  <th>Descripción</th>
                  <th>Moneda</th>
                  <th>Monto</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((item) => (
                  <tr key={item.id}>
                    <td>{formatDate(item.incurredOn)}</td>
                    <td>{labels[item.expenseType]}</td>
                    <td>{item.description}</td>
                    <td>{item.currency}</td>
                    <td>{formatMoney(item.amount, item.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
