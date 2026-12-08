import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Alert,
  Button,
  Card,
  FormField,
  Spinner,
} from "../../components/design-system";
import AiError from "../../components/intelligence/AiError";
import FinancialInsightsResult from "../../components/intelligence/FinancialInsightsResult";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useAction } from "../../hooks/useAction";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import * as finance from "../../services/financeService";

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

export default function FinancePage() {
  const { authorized } = useAuth();
  const [summary, setSummary] = useState<finance.FinanceSummary | null>(null);
  const [movements, setMovements] = useState<finance.Expense[] | null>(null);
  const [policies, setPolicies] = useState<insurance.PolicySummary[]>([]);
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    currency: "",
    expenseType: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [insight, setInsight] = useState<finance.FinancialInsights | null>(
    null,
  );
  const insightAction = useAction();
  // Una explicación anterior no corresponde a filtros nuevos.
  const changeFilters = (next: typeof filters) => {
    setFilters(next);
    setInsight(null);
  };
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await authorized(async (token) => {
        const query = {
          ...(filters.from && { from: filters.from }),
          ...(filters.to && { to: filters.to }),
          ...(filters.currency && {
            currency: filters.currency as "CRC" | "USD",
          }),
          ...(filters.expenseType && {
            expenseType: filters.expenseType as finance.Expense["expenseType"],
          }),
        };
        const [totals, expenseResult, policyResult] = await Promise.all([
          finance.getFinanceSummary(token, query),
          finance.listExpenses(token, query),
          insurance.listPolicies(token),
        ]);
        return { totals, expenseResult, policyResult };
      });
      if (mounted.current) {
        setSummary(result.totals.summary);
        setMovements(result.expenseResult.expenses);
        setPolicies(result.policyResult.policies);
      }
    } catch (cause) {
      if (mounted.current && !(cause instanceof StaleSessionError)) {
        setError(describeApiError(cause, "No pudimos cargar sus finanzas."));
        setSummary(
          (current) =>
            current ?? {
              from: null,
              to: null,
              policyId: null,
              currencies: [],
              monthly: [],
              methodology: "",
            },
        );
        setMovements((current) => current ?? []);
      }
    }
  }, [authorized, filters]);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
  }, [load]);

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
      await load();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos guardar el movimiento."));
    } finally {
      setBusy(false);
    }
  }
  function explain() {
    setInsight(null);
    void insightAction.run(
      (token) =>
        finance.getFinancialInsights(token, {
          ...(filters.from && { from: filters.from }),
          ...(filters.to && { to: filters.to }),
          ...(filters.currency && {
            currency: filters.currency as "CRC" | "USD",
          }),
          ...(filters.expenseType && { expenseType: filters.expenseType }),
        }),
      "FinancialInsights no está disponible.",
      setInsight,
    );
  }

  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Su espacio de asegurado</p>
      <h1>SegurIA Finance</h1>
      <p>
        Registre pagos de primas y otros gastos. Los reembolsos se contabilizan
        desde los abonos de cada seguimiento y no se vuelven a sumar como gasto.
        CRC y USD se presentan por separado.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Registrar movimiento pagado</h2>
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
            Moneda
            <select name="currency" required>
              <option value="CRC">CRC</option>
              <option value="USD">USD</option>
            </select>
          </label>
          <FormField
            label="Fecha del movimiento"
            name="incurredOn"
            type="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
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
          <Button
            type="button"
            variant="secondary"
            onClick={explain}
            disabled={busy}
            loading={insightAction.busy}
          >
            Consultar FinancialInsights
          </Button>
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
        {!summary ? (
          <Spinner label="Calculando resumen financiero" />
        ) : summary.currencies.length === 0 ? (
          <p>No hay movimientos en el período seleccionado.</p>
        ) : (
          <div className="phase-currency-grid">
            {summary.currencies.map((item) => (
              <section className="phase-currency" key={item.currency}>
                <h3>{item.currency}</h3>
                <dl>
                  <div>
                    <dt>Gastos registrados</dt>
                    <dd>{item.expenses}</dd>
                  </div>
                  <div>
                    <dt>Primas pagadas</dt>
                    <dd>{item.premiums}</dd>
                  </div>
                  <div>
                    <dt>Deducibles</dt>
                    <dd>{item.deductible}</dd>
                  </div>
                  <div>
                    <dt>Copagos</dt>
                    <dd>{item.copay}</dd>
                  </div>
                  <div>
                    <dt>Gasto directo</dt>
                    <dd>{item.outOfPocket}</dd>
                  </div>
                  <div>
                    <dt>Otros gastos</dt>
                    <dd>{item.other}</dd>
                  </div>
                  <div>
                    <dt>Reembolsos recibidos</dt>
                    <dd>{item.reimbursementsReceived}</dd>
                  </div>
                </dl>
              </section>
            ))}
          </div>
        )}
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
                  ...sameCurrency.map((row) => Number(row.expenses)),
                );
                const maxRefund = Math.max(
                  0,
                  ...sameCurrency.map((row) =>
                    Number(row.reimbursementsReceived),
                  ),
                );
                const expenseWidth = maxExpense
                  ? Math.max(3, (Number(month.expenses) / maxExpense) * 100)
                  : 3;
                const refundWidth = maxRefund
                  ? Math.max(
                      3,
                      (Number(month.reimbursementsReceived) / maxRefund) * 100,
                    )
                  : 3;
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
                      aria-label={`Gastos ${month.expenses} ${month.currency}`}
                      style={{ width: `${expenseWidth}%` }}
                    />{" "}
                    <span>Gastos {month.expenses}</span>
                    <span
                      className="phase-chart__bar phase-chart__bar--refund"
                      role="img"
                      aria-label={`Recibido ${month.reimbursementsReceived} ${month.currency}`}
                      style={{ width: `${refundWidth}%` }}
                    />
                    <span>Recibido {month.reimbursementsReceived}</span>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}
        <p className="phase-muted">{summary?.methodology}</p>
        {insightAction.busy && (
          <p role="status">Consultando FinancialInsights…</p>
        )}
        <AiError message={insightAction.error} />
        <div aria-live="polite">
          {insight && <FinancialInsightsResult reply={insight} />}
        </div>
      </Card>
      <Card>
        <h2>Historial de gastos pagados</h2>
        {movements === null ? (
          <Spinner label="Cargando movimientos" />
        ) : movements.length === 0 ? (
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
                    <td>{item.incurredOn}</td>
                    <td>{labels[item.expenseType]}</td>
                    <td>{item.description}</td>
                    <td>{item.currency}</td>
                    <td>{item.amount}</td>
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
