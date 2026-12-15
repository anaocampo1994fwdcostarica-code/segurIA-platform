// Datos derivados para mostrar en la tabla y el panel de Mis reembolsos. Solo presentación:
// todos los importes vienen del servidor y nunca se suman entre monedas.
import type { ClaimTracking } from "../../services/claimsService";
import type { StatusTone } from "../design-system/StatusBadge";
import { localIsoDate, formatMoney } from "../../utils/format";
import { toCents, type ClaimPeriod } from "./claimRules";
import type { ClaimTone } from "./claimLabels";

export const NO_TRACKING_NUMBER = "Pendiente de asignar";
export const PAGE_SIZE = 10;

/** Tonos de reembolso -> tonos del StatusBadge del sistema de diseño. */
const BADGE_TONES: Record<ClaimTone, StatusTone> = {
  neutral: "info",
  info: "info",
  warning: "warning",
  success: "success",
  danger: "error",
};
export const badgeTone = (tone: ClaimTone): StatusTone => BADGE_TONES[tone];

const symbol = (currency: string) => (currency === "CRC" ? "₡" : currency);

/** Importe con moneda, o «₡ –» / «USD –» cuando el dato aún no existe. */
export const moneyOrDash = (value: string | null, currency: string) =>
  value === null || value === ""
    ? `${symbol(currency)} –`
    : formatMoney(value, currency);

/** Fecha que se muestra en la lista: la de presentación o, si falta, la de la atención. */
export const claimDate = (claim: ClaimTracking) =>
  claim.submittedOn ?? claim.eventDate;

/** Monto por recibir: saldo del servidor o aprobado − recibido; `null` si no hay aprobado. */
export function amountToReceive(claim: ClaimTracking): string | null {
  const pending = claim.finance?.approvedPending ?? null;
  if (pending !== null) return pending;
  const approved = claim.finance?.amountApproved ?? claim.amountApproved;
  if (approved === null) return null;
  const cents = toCents(approved) - toCents(claim.amountReceived ?? "0");
  const safe = cents < 0n ? 0n : cents;
  const text = safe.toString().padStart(3, "0");
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}

const APPROVED_STATES: ClaimTracking["status"][] = [
  "approved",
  "partially_approved",
  "partially_paid",
  "paid",
];

/**
 * Fecha real de aprobación: último cambio de estado a «aprobado» o «aprobado parcial» en el
 * historial. Sin ese evento no hay dato y no se inventa.
 */
export function approvalDate(claim: ClaimTracking): string | null {
  // Si el estado actual ya no es de aprobación (p. ej. se reabrió), la fecha no aplica.
  if (!APPROVED_STATES.includes(claim.status)) return null;
  const events = (claim.history ?? [])
    .filter(
      (event) =>
        event.toStatus === "approved" ||
        event.toStatus === "partially_approved",
    )
    .map((event) => event.occurredAt)
    .filter((value) => !Number.isNaN(new Date(value).getTime()))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  return events[0] ?? null;
}

const MONTHS: Record<Exclude<ClaimPeriod, "" | "custom">, number> = {
  "3m": 3,
  "6m": 6,
  "12m": 12,
};

/** Desde/Hasta (AAAA-MM-DD) de un periodo fijo, del día de hoy hacia atrás. */
export function periodRange(
  period: Exclude<ClaimPeriod, "" | "custom">,
  today: Date = new Date(),
) {
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const day = from.getDate();
  from.setMonth(from.getMonth() - MONTHS[period]);
  // 31 de agosto menos 6 meses no existe en febrero: se queda en el último día del mes.
  if (from.getDate() !== day) from.setDate(0);
  return { from: localIsoDate(from), to: localIsoDate(today) };
}

export type SortKey = "request" | "date";
export type SortDirection = "asc" | "desc";

export function sortClaims(
  items: ClaimTracking[],
  key: SortKey | null,
  direction: SortDirection,
): ClaimTracking[] {
  if (!key) return items;
  const factor = direction === "asc" ? 1 : -1;
  const value = (claim: ClaimTracking) =>
    key === "request" ? (claim.trackingNumber ?? "") : claimDate(claim);
  return [...items].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    // Sin número de seguimiento: siempre al final, sea cual sea la dirección.
    if (key === "request" && (!left || !right) && left !== right)
      return left ? -1 : 1;
    return (
      factor *
      left.localeCompare(right, "es", { numeric: true, sensitivity: "base" })
    );
  });
}
