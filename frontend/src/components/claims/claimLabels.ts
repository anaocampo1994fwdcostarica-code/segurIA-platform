import type { ClaimStatus } from "../../services/claimsService";

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  draft: "Borrador",
  submitted: "Registrado ante la aseguradora",
  in_review: "En revisión",
  information_required: "Información pendiente",
  approved: "Monto aprobado",
  partially_approved: "Aprobación parcial",
  rejected: "No reconocido",
  paid: "Recibido por completo",
  closed: "Cerrado",
};
export const claimStatusLabel = (status: string) =>
  CLAIM_STATUS_LABELS[status as ClaimStatus] ?? status;
