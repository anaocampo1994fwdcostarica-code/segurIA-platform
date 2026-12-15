// Grupos de estados que comparten la dona del inicio y los filtros de Mis reembolsos.
// El parámetro «estado» de la dirección elige uno; `filter` es el valor del selector de estado.
import type { ClaimStatus } from "../../services/claimsService";

export interface ClaimGroup {
  param: string;
  filter: string;
  label: string;
  statuses: ClaimStatus[];
  /** Solo aparece si hay trámites en él. */
  onlyIfAny?: boolean;
}

export const CLAIM_GROUPS: ClaimGroup[] = [
  {
    param: "pendientes-presentar",
    filter: "group:preparing",
    label: "Pendientes de presentar",
    statuses: ["draft", "ready_to_send"],
  },
  {
    param: "en-tramite",
    filter: "group:open",
    label: "En trámite",
    statuses: ["submitted", "in_review", "information_required"],
  },
  {
    // Un pago parcial conserva saldo pendiente: sigue aquí hasta completarse.
    param: "aprobados-pendientes",
    filter: "group:approved_pending",
    label: "Aprobados pendientes de pago",
    statuses: ["approved", "partially_approved", "partially_paid"],
  },
  {
    param: "pagados",
    filter: "group:paid",
    label: "Pagados",
    statuses: ["paid"],
  },
  {
    param: "rechazados",
    filter: "rejected",
    label: "Rechazados",
    statuses: ["rejected"],
    onlyIfAny: true,
  },
  {
    param: "cerrados",
    filter: "closed",
    label: "Cerrados",
    statuses: ["closed"],
    onlyIfAny: true,
  },
];

export const claimGroupPath = (param: string) =>
  `/asegurado/reembolsos?estado=${param}`;

/** Valor del selector de estado que pide la dirección; "" si no pide ninguno conocido. */
export const filterFromParam = (param: string | null) =>
  CLAIM_GROUPS.find((group) => group.param === param)?.filter ?? "";
