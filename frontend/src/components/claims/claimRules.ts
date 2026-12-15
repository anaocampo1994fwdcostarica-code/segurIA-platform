// Reglas de pantalla para Mis reembolsos. El servidor valida de nuevo todo; esto solo evita
// mostrar acciones que de antemano no aplican. Los importes se comparan como centavos enteros
// (BigInt): nunca con números de punto flotante.
import type {
  ClaimStatus,
  ClaimTracking,
  ClaimsSummary,
} from "../../services/claimsService";

/** Estados a los que la persona puede pasar a mano desde cada estado actual. */
export const TRACKING_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  draft: ["ready_to_send", "submitted", "closed"],
  ready_to_send: ["draft", "submitted", "closed"],
  submitted: [
    "in_review",
    "information_required",
    "approved",
    "rejected",
    "closed",
  ],
  in_review: ["information_required", "approved", "rejected", "closed"],
  information_required: [
    "submitted",
    "in_review",
    "approved",
    "rejected",
    "closed",
  ],
  approved: ["closed"],
  partially_approved: ["closed"],
  partially_paid: ["closed"],
  rejected: ["closed"],
  paid: ["closed"],
  closed: [],
};
const FINAL: ClaimStatus[] = ["rejected", "paid", "closed"];
const CAN_MARK_SUBMITTED: ClaimStatus[] = [
  "draft",
  "ready_to_send",
  "information_required",
];
const PAYABLE: ClaimStatus[] = [
  "approved",
  "partially_approved",
  "partially_paid",
];

/** Texto decimal con dos decimales ("45000" -> "45000.00"); acepta coma o punto. */
export function parseAmount(input: string): string | null {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole = "0", cents = ""] = text.split(".");
  return `${whole.replace(/^0+(?=\d)/, "")}.${cents.padEnd(2, "0")}`;
}
/** Centavos enteros de un texto decimal ("45000.00" -> 4500000n). */
export function toCents(value: string): bigint {
  const [whole = "0", cents = ""] = value.trim().split(".");
  return BigInt(whole) * 100n + BigInt((cents + "00").slice(0, 2));
}

export function canRegisterSubmission(claim: ClaimTracking) {
  return !FINAL.includes(claim.status);
}
export function submissionChangesStatus(status: ClaimStatus) {
  return CAN_MARK_SUBMITTED.includes(status);
}
export function canUpdateTracking(claim: ClaimTracking) {
  return claim.status !== "closed";
}
export function canRegisterPayment(claim: ClaimTracking) {
  const pending = claim.finance?.approvedPending ?? null;
  return (
    PAYABLE.includes(claim.status) &&
    (claim.finance?.amountApproved ?? null) !== null &&
    pending !== null &&
    toCents(pending) > 0n
  );
}
export function paymentDisabledReason(claim: ClaimTracking): string | null {
  if (canRegisterPayment(claim)) return null;
  if ((claim.finance?.amountApproved ?? null) === null)
    return "Podrá registrar un pago cuando indique el monto aprobado.";
  if (claim.status === "paid") return "Este reembolso ya está pagado.";
  if (!PAYABLE.includes(claim.status))
    return "Solo se registran pagos de reembolsos aprobados.";
  return "No queda monto aprobado pendiente de pago.";
}
export function trackingDisabledReason(claim: ClaimTracking): string | null {
  return canUpdateTracking(claim)
    ? null
    : "Este reembolso ya no admite cambios de seguimiento.";
}

/** Periodo de la fila de filtros: "" = todo el tiempo; los fijos calculan from/to. */
export type ClaimPeriod = "" | "3m" | "6m" | "12m" | "custom";

export interface ClaimFilterState {
  q: string;
  period: ClaimPeriod;
  /** "", "group:pending", "group:paid" o un estado concreto. */
  state: string;
  careType: string;
  insurer: string;
  from: string;
  to: string;
}
export const NO_FILTERS: ClaimFilterState = {
  q: "",
  period: "",
  state: "",
  careType: "",
  insurer: "",
  from: "",
  to: "",
};
export const hasFilters = (filters: ClaimFilterState) =>
  Object.entries(filters).some(([key, value]) => key !== "period" && value);

export const EMPTY_SUMMARY: ClaimsSummary = {
  totalCount: 0,
  paidCount: 0,
  openCount: 0,
  byCurrency: [],
};

export const MAILTO_BODY_LIMIT = 1800;
// Estricta a propósito: sin «? & , ; # %» ni comillas, para que una dirección no pueda inyectar
// parámetros (cc, bcc, body) en el enlace mailto.
export const EMAIL =
  /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const isSafeEmail = (value: string) => EMAIL.test(value.trim());
export const safePhone = (value: string) => value.replace(/[^\d+\-() ]/g, "");

export function buildMailto(to: string, subject: string, body: string) {
  // El límite se aplica sobre el texto ya codificado: acentos y saltos de línea crecen al codificarse.
  // Se recorta por caracteres completos: medio emoji haría fallar encodeURIComponent.
  let chars = Array.from(body).slice(0, MAILTO_BODY_LIMIT);
  while (encodeURIComponent(chars.join("")).length > MAILTO_BODY_LIMIT)
    chars = chars.slice(0, -20);
  const text = chars.join("");
  const address = encodeURIComponent(to.trim()).replace("%40", "@");
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}
