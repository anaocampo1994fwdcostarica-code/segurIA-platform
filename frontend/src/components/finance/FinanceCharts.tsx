import type { CSSProperties } from "react";
import type { FinanceSummary } from "../../services/financeService";
import { formatMoney } from "../../utils/format";

const CATEGORY_ROWS = [
  ["premiums", "Primas"],
  ["deductible", "Deducibles"],
  ["copay", "Copagos"],
  ["outOfPocket", "Gastos directos"],
  ["other", "Otros gastos"],
] as const;
const COLORS = ["#07075c", "#0077aa", "#00a8c8", "#55cbe0", "#91dce9"];
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`))
    .replace(".", "");

function EvolutionChart({
  summary,
  currency,
}: {
  summary: FinanceSummary;
  currency: "CRC" | "USD";
}) {
  const rows = summary.monthly
    .filter((item) => item.currency === currency)
    .sort((a, b) => a.month.localeCompare(b.month));
  const maximum = Math.max(
    0,
    ...rows.flatMap((row) => [
      Number(row.expenses),
      Number(row.reimbursementsReceived),
    ]),
  );
  return (
    <section
      className="finance-panel"
      aria-label={`Evolución mensual en ${currency}`}
    >
      <h2>Evolución mensual</h2>
      {rows.length === 0 ? (
        <p className="finance-empty">
          No hay movimientos para graficar en {currency}.
        </p>
      ) : (
        <>
          <div className="finance-chart-legend" aria-hidden="true">
            <span>
              <i className="finance-chart-legend__expenses" /> Gastos
            </span>
            <span>
              <i className="finance-chart-legend__refunds" /> Reembolsos
              recibidos
            </span>
          </div>
          <div className="finance-month-chart" aria-hidden="true">
            {rows.map((row) => (
              <div className="finance-month-chart__month" key={row.month}>
                <div className="finance-month-chart__bars">
                  <span
                    className="finance-month-chart__bar finance-month-chart__bar--expenses"
                    style={{
                      height: `${maximum ? (Number(row.expenses) / maximum) * 100 : 0}%`,
                    }}
                  />
                  <span
                    className="finance-month-chart__bar finance-month-chart__bar--refunds"
                    style={{
                      height: `${maximum ? (Number(row.reimbursementsReceived) / maximum) * 100 : 0}%`,
                    }}
                  />
                </div>
                <small>{monthLabel(row.month)}</small>
              </div>
            ))}
          </div>
          <div className="sr-only">
            <table>
              <caption>
                Evolución mensual de gastos y reembolsos en {currency}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Mes</th>
                  <th scope="col">Gastos</th>
                  <th scope="col">Reembolsos recibidos</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.month}>
                    <th scope="row">
                      {monthLabel(row.month)} {row.month.slice(0, 4)}
                    </th>
                    <td>{formatMoney(row.expenses, currency)}</td>
                    <td>{formatMoney(row.reimbursementsReceived, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function CategoryChart({
  summary,
  currency,
}: {
  summary: FinanceSummary;
  currency: "CRC" | "USD";
}) {
  const totals = summary.currencies.find((row) => row.currency === currency);
  if (!totals) {
    return (
      <section
        className="finance-panel"
        aria-label={`Gastos por tipo de movimiento en ${currency}`}
      >
        <h2>Gastos por tipo de movimiento</h2>
        <p className="finance-empty">
          No hay gastos registrados en {currency}.
        </p>
      </section>
    );
  }
  const items = CATEGORY_ROWS.map(([key, label], index) => ({
    key,
    label,
    value: totals[key],
    amount: Number(totals[key]),
    color: COLORS[index]!,
  })).filter((item) => item.amount > 0);
  const sum = items.reduce((total, item) => total + item.amount, 0);
  const gradient = items
    .reduce<Array<{ color: string; start: number; end: number }>>(
      (segments, item) => {
        const start = segments.at(-1)?.end ?? 0;
        const end = start + (sum ? (item.amount / sum) * 100 : 0);
        segments.push({ color: item.color, start, end });
        return segments;
      },
      [],
    )
    .map(({ color, start, end }) => `${color} ${start}% ${end}%`)
    .join(", ");
  return (
    <section
      className="finance-panel"
      aria-label={`Gastos por tipo de movimiento en ${currency}`}
    >
      <h2>Gastos por tipo de movimiento</h2>
      {items.length === 0 ? (
        <p className="finance-empty">
          No hay gastos registrados en {currency}.
        </p>
      ) : (
        <div className="finance-category-layout">
          <div
            className="finance-donut"
            aria-hidden="true"
            style={
              {
                "--finance-donut": `conic-gradient(${gradient})`,
              } as CSSProperties
            }
          >
            <div>
              <strong>{formatMoney(totals.expenses, currency)}</strong>
              <span>Total registrado</span>
            </div>
          </div>
          <table className="finance-category-table">
            <caption className="sr-only">
              Gastos por tipo de movimiento en {currency}
            </caption>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                <th scope="col">Monto</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_ROWS.map(([key, label], index) => (
                <tr key={key}>
                  <th scope="row">
                    <span
                      className="finance-category-swatch"
                      style={{ backgroundColor: COLORS[index] }}
                    />
                    {label}
                  </th>
                  <td>{formatMoney(totals[key], currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function FinanceCharts({
  summary,
  currencies,
}: {
  summary: FinanceSummary;
  currencies: Array<"CRC" | "USD">;
}) {
  if (currencies.length === 0) {
    return (
      <p className="finance-empty">
        No hay datos para mostrar en este período.
      </p>
    );
  }
  return (
    <div className="finance-analytics">
      {currencies.map((currency) => (
        <div className="finance-analytics__currency" key={currency}>
          <h3>{currency}</h3>
          <div className="finance-analytics__panels">
            <EvolutionChart summary={summary} currency={currency} />
            <CategoryChart summary={summary} currency={currency} />
          </div>
        </div>
      ))}
    </div>
  );
}
