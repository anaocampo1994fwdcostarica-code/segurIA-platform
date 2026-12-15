// Presentación de importes y estados de «Estimar costos». No calcula nada.
import type { CostCondition, CostLine } from "../../services/costService";

export type Currency = "CRC" | "USD" | null | undefined;

/** ₡100 000 (sin decimales si es entero). Nunca mezcla monedas. */
export function money(value: string | number, currency: Currency): string {
  const number = Number(value);
  const whole = Number.isInteger(number);
  return new Intl.NumberFormat("es-CR", {
    ...(currency && { style: "currency", currency }),
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(number);
}
export const fromCents = (cents: number) => (cents / 100).toFixed(2);

export const LINE_LABELS: Record<CostLine["key"], string> = {
  excess: "Exceso sobre la tarifa reconocida",
  deductible: "Deducible",
  coinsurance: "Coaseguro a su cargo",
  copay: "Copago",
  over_limit: "Exceso sobre el límite del beneficio",
};

export const STATUS_LABELS = {
  identified: null,
  zero_explicit: "Cero según el documento",
  not_applicable: "No aplica según el contrato",
  not_found: "No encontrado en el documento",
} as const;

/** Valor visible de una condición, o null si no consta. */
export function conditionValue(item: CostCondition, currency: Currency) {
  if (item.status === "not_applicable") return "No aplica";
  if (item.value === null) return null;
  if (item.key === "coverage" || item.key === "coinsurance")
    return `${item.value} %`;
  return money(fromCents(item.value), currency);
}

/** Acepta «100 000», «100000,50» o «100000.50» y devuelve «100000.50», o null si no es un monto. */
export function normalizeMoney(raw: string): string | null {
  let text = raw.replace(/[\s\u00a0\u202f₡$]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text))
    text = text.replace(/\./g, "").replace(",", ".");
  else text = text.replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(text) ? text : null;
}
