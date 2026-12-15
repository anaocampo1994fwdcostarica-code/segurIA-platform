import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Card, Spinner } from "../design-system";
import Icon from "../private/Icon";
import type { FinanceSummary } from "../../services/financeService";
import { formatMoney } from "../../utils/format";
import {
  buildTrend,
  monthLabel,
  PERIODS,
  trendCurrencies,
  type Currency,
  type Period,
  type Trend,
} from "./trendData";

const TrendChart = lazy(() => import("./TrendChart"));
const CURRENCY_NAMES: Record<Currency, string> = {
  CRC: "Colones (CRC)",
  USD: "Dólares (USD)",
};

/** Gastos y reembolsos por mes, una moneda a la vez: nunca se suman CRC y USD. */
export default function TrendPanel({
  finance,
}: {
  finance: Partial<FinanceSummary> | undefined;
}) {
  const [period, setPeriod] = useState<Period>(6);
  const [chosen, setChosen] = useState<Currency>("CRC");
  const available =
    finance?.claimSpendMonthly && finance.monthly ? finance : null;
  const currencies = available ? trendCurrencies(available) : [];
  const currency = currencies.includes(chosen)
    ? chosen
    : (currencies[0] ?? "CRC");
  const trend = available ? buildTrend(available, currency, period) : null;
  const hasPlottedAmounts = trend?.points.some(
    (point) =>
      Number(point.providerPaid) > 0 ||
      Number(point.received) > 0 ||
      Number(point.outOfPocket) > 0,
  );

  return (
    <Card className="dash-panel dash-trend" aria-labelledby="dash-trend-title">
      <header className="dash-panel__head">
        <span className="icon-badge">
          <Icon name="finance" />
        </span>
        <div className="dash-panel__title">
          <h2 id="dash-trend-title">Evolución de gastos y reembolsos</h2>
          <p>Lo que usted registró, por mes</p>
        </div>
        <div className="dash-controls">
          {currencies.length > 1 && (
            <label>
              <span className="sr-only">Moneda</span>
              <select
                value={currency}
                onChange={(event) => setChosen(event.target.value as Currency)}
              >
                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {CURRENCY_NAMES[code]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="sr-only">Período</span>
            <select
              value={period}
              onChange={(event) =>
                setPeriod(Number(event.target.value) as Period)
              }
            >
              {PERIODS.map((months) => (
                <option key={months} value={months}>
                  {months} meses
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      {!trend ? (
        <p className="dash-empty">
          No disponible: no pudimos obtener sus gastos y pagos por mes.
        </p>
      ) : currencies.length === 0 ? (
        <p className="dash-empty">
          Todavía no hay datos para el gráfico. Registre reembolsos con su fecha
          de atención y los pagos que reciba.
        </p>
      ) : trend.monthsWithData === 0 ? (
        <p className="dash-empty">
          No hay gastos ni pagos en los últimos {period} meses. Tiene registros
          fuera de este período.
        </p>
      ) : !hasPlottedAmounts ? (
        <p className="dash-empty">
          Hay solicitudes registradas, pero todavía no hay montos pagados al
          proveedor ni reembolsos recibidos para graficar en este período.
        </p>
      ) : (
        <TrendBody trend={trend} currency={currency} period={period} />
      )}
    </Card>
  );
}

function TrendBody({
  trend,
  currency,
  period,
}: {
  trend: Trend;
  currency: Currency;
  period: Period;
}) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    if (typeof ResizeObserver === "undefined") {
      setChartWidth(element.clientWidth || 600);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setChartWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const money = (value: string | null) =>
    value === null ? "Sin dato" : formatMoney(value, currency);
  const notes: string[] = [];
  if (trend.monthsWithData === 1) {
    const month = trend.points.find((point) => point.hasData)!.month;
    notes.push(
      `Solo hay registros de ${monthLabel(month)}: faltan datos de otros meses para ver una evolución.`,
    );
  }
  if (!trend.hasOutOfPocket)
    notes.push(
      "Sin gasto de bolsillo: se calcula cuando todos los trámites de un mes están resueltos y tienen anotado lo pagado al proveedor.",
    );
  else if (trend.unknownOutOfPocket > 0)
    notes.push(
      `El gasto de bolsillo falta en ${trend.unknownOutOfPocket} mes(es) con trámites sin resolver o sin pago al proveedor.`,
    );
  if (trend.withoutProviderAmount > 0)
    notes.push(
      `${trend.withoutProviderAmount} trámite(s) tienen monto solicitado sin pago al proveedor registrado; no se incluyen como gasto médico en el gráfico.`,
    );
  if (trend.monthsOutside > 0)
    notes.push(`Hay ${trend.monthsOutside} mes(es) fuera del período elegido.`);

  return (
    <>
      <p className="dash-trend__reference">
        Período hasta {monthLabel(trend.referenceMonth)}
      </p>
      <div className="dash-chart" ref={chartRef} aria-hidden="true">
        <Suspense fallback={<Spinner label="Cargando el gráfico" />}>
          {chartWidth > 0 && (
            <TrendChart
              points={trend.points}
              currency={currency}
              showOutOfPocket={trend.hasOutOfPocket}
              width={chartWidth}
            />
          )}
        </Suspense>
      </div>
      {/* Las mismas cifras en texto, para lectores de pantalla. */}
      <div className="sr-only">
        <table>
          <caption>
            Gastos y reembolsos en {currency}, últimos {period} meses
          </caption>
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col">Pagado al proveedor</th>
              <th scope="col">Solicitado sin pago anotado</th>
              <th scope="col">Reembolsos recibidos</th>
              <th scope="col">Gasto de bolsillo</th>
            </tr>
          </thead>
          <tbody>
            {trend.points.map((point) => (
              <tr key={point.month}>
                <th scope="row">{point.label}</th>
                <td>{money(point.providerPaid)}</td>
                <td>{money(point.requestedOnly)}</td>
                <td>{money(point.received)}</td>
                <td>{money(point.outOfPocket)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.length > 0 && (
        <ul className="dash-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </>
  );
}
