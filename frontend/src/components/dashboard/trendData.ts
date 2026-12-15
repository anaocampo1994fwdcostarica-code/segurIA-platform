// Serie mensual del inicio. No calcula dinero: toma las sumas por mes del servicio financiero
// (gasto por fecha de atención, pagos por fecha de recibo) y solo las ordena en el período.
// Un mes sin registros queda vacío (null): no se rellena con cifras.
import type { FinanceSummary } from "../../services/financeService";

export type Currency = "CRC" | "USD";
export const PERIODS = [3, 6, 12] as const;
export type Period = (typeof PERIODS)[number];

const MONTHS = "Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic".split(" ");

export interface TrendPoint {
  month: string;
  label: string;
  /** Importes como texto decimal del backend; null = sin registro o desconocido. */
  providerPaid: string | null;
  requestedOnly: string | null;
  received: string | null;
  outOfPocket: string | null;
  hasData: boolean;
}

export interface Trend {
  points: TrendPoint[];
  referenceMonth: string;
  monthsWithData: number;
  /** Meses con registros anteriores o posteriores al período elegido. */
  monthsOutside: number;
  withoutProviderAmount: number;
  /** Meses con gasto cuyo gasto de bolsillo todavía no se conoce. */
  unknownOutOfPocket: number;
  hasOutOfPocket: boolean;
}

/** Los últimos `count` meses del calendario, terminando en el mes de `today`. */
export function lastMonths(count: number, today: Date): string[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      today.getFullYear(),
      today.getMonth() - (count - 1 - index),
      1,
    );
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
}

export const monthLabel = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(2, 4)}`;

const positive = (value: string | undefined) => /[1-9]/.test(value ?? "");

export function trendCurrencies(finance: Partial<FinanceSummary>): Currency[] {
  return [
    ...new Set([
      ...(finance.claimSpendMonthly ?? []).map((row) => row.currency),
      ...(finance.monthly ?? [])
        .filter((row) => positive(row.reimbursementsReceived))
        .map((row) => row.currency),
    ]),
  ].sort();
}

export function buildTrend(
  finance: Partial<FinanceSummary>,
  currency: Currency,
  period: Period,
  today: Date = new Date(),
): Trend {
  const spend = new Map(
    (finance.claimSpendMonthly ?? [])
      .filter((row) => row.currency === currency)
      .map((row) => [row.month, row]),
  );
  const received = new Map(
    (finance.monthly ?? [])
      .filter(
        (row) =>
          row.currency === currency && positive(row.reimbursementsReceived),
      )
      .map((row) => [row.month, row.reimbursementsReceived]),
  );
  const latestRecorded = [...spend.keys(), ...received.keys()].sort().at(-1);
  const currentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  // Los movimientos de una demostración futura conservan su fecha. Se usa el
  // último mes registrado como referencia visible, sin cambiar el reloj.
  const referenceMonth =
    latestRecorded && latestRecorded > currentMonth
      ? latestRecorded
      : currentMonth;
  const [year, monthNumber] = referenceMonth.split("-").map(Number);
  const months = lastMonths(period, new Date(year!, monthNumber! - 1, 1));
  const points = months.map((month): TrendPoint => {
    const row = spend.get(month);
    const paid = received.get(month);
    const hasData = row !== undefined || paid !== undefined;
    return {
      month,
      label: monthLabel(month),
      providerPaid: row ? row.providerPaid : null,
      requestedOnly:
        row && row.withoutProviderAmount > 0 ? row.requestedOnly : null,
      received: hasData ? (paid ?? "0.00") : null,
      outOfPocket: row?.outOfPocket ?? null,
      hasData,
    };
  });
  const all = new Set([...spend.keys(), ...received.keys()]);
  const inPeriod = months.filter((month) => all.has(month));
  return {
    points,
    referenceMonth,
    monthsWithData: inPeriod.length,
    monthsOutside: all.size - inPeriod.length,
    withoutProviderAmount: months.reduce(
      (total, month) => total + (spend.get(month)?.withoutProviderAmount ?? 0),
      0,
    ),
    unknownOutOfPocket: months.filter(
      (month) => spend.get(month)?.outOfPocket === null,
    ).length,
    hasOutOfPocket: points.some((point) => point.outOfPocket !== null),
  };
}
