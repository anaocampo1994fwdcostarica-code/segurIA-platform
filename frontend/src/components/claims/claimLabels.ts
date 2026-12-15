import type { CareType, ClaimStatus } from "../../services/claimsService";
import type { IconName } from "../private/Icon";

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  draft: "En preparación",
  ready_to_send: "Listo para enviar",
  submitted: "Enviado",
  in_review: "En revisión",
  information_required: "Documentos pendientes",
  approved: "Aprobado",
  partially_approved: "Aprobado",
  partially_paid: "Pago parcial",
  paid: "Pagado",
  rejected: "Rechazado",
  closed: "Cerrado",
};
export const claimStatusLabel = (status: string) =>
  CLAIM_STATUS_LABELS[status as ClaimStatus] ?? status;

export type ClaimTone = "neutral" | "info" | "warning" | "success" | "danger";
/** Color del chip de estado; el texto siempre acompaña al color. */
export const CLAIM_STATUS_TONES: Record<ClaimStatus, ClaimTone> = {
  draft: "neutral",
  ready_to_send: "info",
  submitted: "info",
  in_review: "info",
  information_required: "warning",
  approved: "success",
  partially_approved: "success",
  partially_paid: "warning",
  paid: "success",
  rejected: "danger",
  closed: "neutral",
};
export const claimStatusTone = (status: string): ClaimTone =>
  CLAIM_STATUS_TONES[status as ClaimStatus] ?? "neutral";

export const CARE_TYPE_LABELS: Record<CareType, string> = {
  psychology: "Psicología",
  physiotherapy: "Fisioterapia",
  general: "Consulta general",
  specialist: "Especialidades",
  medication: "Medicamentos",
  laboratory: "Laboratorios",
  diagnostics: "Estudios diagnósticos",
  hospitalization: "Hospitalización",
  other: "Otros",
};
/** Ícono lineal por tipo de atención (decorativo: el nombre siempre va en texto). */
export const CARE_TYPE_ICONS: Record<CareType, IconName> = {
  psychology: "care-psychology",
  physiotherapy: "care-physiotherapy",
  general: "care-general",
  specialist: "care-specialist",
  medication: "care-medication",
  laboratory: "care-laboratory",
  diagnostics: "care-diagnostics",
  hospitalization: "care-hospitalization",
  other: "care-other",
};
export const CARE_TYPES = Object.keys(CARE_TYPE_LABELS) as CareType[];

/** Tipo de atención solo si el texto coincide exactamente con uno (sin adivinar). */
export function matchCareType(text: string | null | undefined) {
  const wanted = (text ?? "").trim().toLowerCase();
  if (!wanted) return "";
  return CARE_TYPES.find(
    (key) => key === wanted || CARE_TYPE_LABELS[key].toLowerCase() === wanted,
  );
}

export const DOCUMENT_CATEGORY_LABELS: Record<string, string> = {
  invoice: "Factura",
  receipt: "Comprobante",
  medical_report: "Informe médico",
  prescription: "Receta",
  claim_form: "Formulario de reclamo",
  expedient: "Expediente",
  other: "Otro documento",
};
export const documentCategoryLabel = (category: string) =>
  DOCUMENT_CATEGORY_LABELS[category] ??
  (/^[a-z]+(_[a-z]+)*$/.test(category) && category.includes("_")
    ? "Documento del trámite"
    : category);

/** Fórmula visible junto a la cifra, en el resumen y en Mis reembolsos. */
export const APPROVED_PENDING_FORMULA =
  "Aprobado pendiente de pago = aprobado − recibido, en trámites aprobados.";
