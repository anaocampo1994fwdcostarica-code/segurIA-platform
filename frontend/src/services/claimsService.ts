import { apiDownload, apiDownloadPost, apiRequest, apiUpload } from "./api";
import type { PolicySummary } from "./insuranceService";
import { normalizeClaim } from "./claimNormalize";

export type ClaimStatus =
  | "draft"
  | "ready_to_send"
  | "submitted"
  | "in_review"
  | "information_required"
  | "approved"
  | "partially_approved"
  | "partially_paid"
  | "rejected"
  | "paid"
  | "closed";
export type CareType =
  | "psychology"
  | "physiotherapy"
  | "general"
  | "specialist"
  | "medication"
  | "laboratory"
  | "diagnostics"
  | "hospitalization"
  | "other";
/** Importes calculados por el servidor (texto decimal, nunca se suman en el navegador). */
export interface ClaimFinance {
  costOriginal: string;
  costSource: "provider" | "requested";
  amountRequested: string;
  amountApproved: string | null;
  amountReceived: string;
  /** Saldo aprobado aún sin pagar; `null` mientras no hay monto aprobado. */
  approvedPending: string | null;
  unrecovered: string;
  unrecoveredIsFinal: boolean;
  /** Recibido ÷ pagado al proveedor (no es el porcentaje contractual de cobertura). */
  recoveredPercent: number;
}
export interface ClaimRequirement {
  id: string;
  sourceClauseId: string | null;
  title: string;
  description: string;
  fulfilled: boolean;
  fulfilledAt: string | null;
}
export interface ClaimTracking {
  id: string;
  policyId: string;
  policyType: string;
  claimType: "reimbursement" | "indemnity";
  title: string;
  description: string | null;
  status: ClaimStatus;
  eventDate: string;
  submittedAt: string | null;
  nextDeadline: string | null;
  deadlineDays: number | null;
  deadlineStatus: "none" | "overdue" | "upcoming" | "scheduled";
  amountRequested: string;
  amountApproved: string | null;
  amountReceived: string;
  currency: "CRC" | "USD";
  externalReference: string | null;
  careType: CareType;
  careLabel: string;
  providerName: string | null;
  amountPaidProvider: string;
  /** Fecha de presentación (AAAA-MM-DD) o `null` si aún no se presentó. */
  submittedOn: string | null;
  trackingNumber: string | null;
  finance: ClaimFinance;
  requirements: ClaimRequirement[];
  requirementEvidence?: Array<{
    id: string;
    requirementId: string;
    documentId: string;
    reviewStatus: string;
    evidenceNote: string | null;
    reviewedAt: string | null;
    retiredAt: string | null;
    createdAt: string;
  }>;
  documents: Array<{
    id: string;
    category: string;
    filename: string;
    sizeBytes: number;
    sha256: string;
    createdAt: string;
  }>;
  receipts: Array<{
    id: string;
    amount: string;
    currency: string;
    receivedOn: string;
    reference: string | null;
    createdAt: string;
  }>;
  history: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    occurredAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}
export interface ExpedientPage {
  sourcePage: number;
  position: number;
  included: boolean;
  rotation: 0 | 90 | 180 | 270;
}
export interface ExpedientManifest {
  schemaVersion: 1;
  documents: Array<{
    documentId: string;
    position: number;
    pages: ExpedientPage[];
  }>;
}
export interface ExpedientDocument {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: string;
  pageCount: number | null;
  position: number;
  included: boolean;
  documentType: { id: string; code: string; label: string } | null;
  createdAt: string;
}
export interface ExpedientVersion {
  id: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  sha256: string;
  pageCount: number;
  manifest: ExpedientManifest & { pageCount: number };
  createdAt: string;
}
export interface ClaimExpedient {
  insurer: { name: string | null; verification: "not_verified" };
  documents: ExpedientDocument[];
  versions: ExpedientVersion[];
}
export interface ClaimCurrencySummary {
  currency: "CRC" | "USD";
  count: number;
  paidCount: number;
  openCount: number;
  totalRequested: string;
  totalReceived: string;
  openRequested: string;
  approvedPending: string;
  totalCost: string;
}
export interface ClaimsSummary {
  totalCount: number;
  paidCount: number;
  openCount: number;
  byCurrency: ClaimCurrencySummary[];
}
export interface EmailContact {
  name: string | null;
  role: string | null;
  phone?: string | null;
  email: string | null;
  providerName?: string | null;
  dataOrigin?: string | null;
}
export interface ClaimEmailDraft {
  recipient: EmailContact | null;
  contacts: EmailContact[];
  subject: string;
  body: string;
}
export type ClaimGroupName =
  "pending" | "paid" | "preparing" | "open" | "approved_pending";
export interface ClaimFilters {
  status?: ClaimStatus;
  group?: ClaimGroupName;
  careType?: CareType;
  insurerId?: string;
  claimType?: "reimbursement" | "indemnity";
  currency?: "CRC" | "USD";
  policyId?: string;
  from?: string;
  to?: string;
  q?: string;
}
const query = (filters: object) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(
    ([key, value]) =>
      typeof value === "string" && value && params.set(key, value),
  );
  const search = params.toString();
  return search ? `?${search}` : "";
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const oneClaim = (result: { claim: ClaimTracking }) => ({
  ...result,
  claim: normalizeClaim(result.claim),
});
export const listClaims = (token: string, filters: ClaimFilters = {}) =>
  apiRequest<{ claims: ClaimTracking[] }>(`/api/claims${query(filters)}`, {
    headers: auth(token),
  }).then((result) => ({
    ...result,
    claims: (result.claims ?? []).map(normalizeClaim),
  }));
export const getClaims = listClaims;
export interface NewClaimInput {
  policyId: string;
  careType: CareType;
  eventDate: string;
  providerName: string;
  amountPaidProvider: string;
  amountRequested: string;
  currency: "CRC" | "USD";
  description?: string;
  externalReference?: string;
}
export const createClaim = (input: NewClaimInput) => (token: string) =>
  apiRequest<{ claim: ClaimTracking }>("/api/claims", {
    method: "POST",
    body: input,
    headers: auth(token),
  }).then(oneClaim);
export const getClaim = (token: string, claimId: string) =>
  apiRequest<{ claim: ClaimTracking }>(
    `/api/claims/${encodeURIComponent(claimId)}`,
    { headers: auth(token) },
  ).then(oneClaim);
export const getClaimsSummary = (token: string) =>
  apiRequest<{ summary: ClaimsSummary }>("/api/claims/summary", {
    headers: auth(token),
  }).then((result) => ({
    summary: {
      totalCount: result.summary?.totalCount ?? 0,
      paidCount: result.summary?.paidCount ?? 0,
      openCount: result.summary?.openCount ?? 0,
      byCurrency: result.summary?.byCurrency ?? [],
    },
  }));
export const getClaimEmailDraft = (token: string, claimId: string) =>
  apiRequest<{ draft: ClaimEmailDraft }>(
    `/api/claims/${encodeURIComponent(claimId)}/email-draft`,
    { headers: auth(token) },
  );
export interface ClaimUpdateInput {
  status?: ClaimStatus;
  submittedOn?: string;
  externalReference?: string;
  amountApproved?: string;
  note?: string;
}
export const updateClaim =
  (id: string, input: ClaimUpdateInput) => (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(id)}`,
      { method: "PATCH", body: input, headers: auth(token) },
    ).then(oneClaim);
export const fulfillRequirement =
  (claimId: string, requirementId: string, fulfilled: boolean) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/requirements/${encodeURIComponent(requirementId)}`,
      { method: "PATCH", body: { fulfilled }, headers: auth(token) },
    ).then(oneClaim);
export const linkRequirementDocument =
  (
    claimId: string,
    requirementId: string,
    documentId: string,
    reviewStatus: "associated" | "retired" = "associated",
  ) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/requirements/${encodeURIComponent(requirementId)}/documents/${encodeURIComponent(documentId)}`,
      { method: "PUT", body: { reviewStatus }, headers: auth(token) },
    );
export const attachClaimDocument =
  (claimId: string, documentId: string, documentTypeItemId?: string) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/documents`,
      {
        method: "POST",
        body: {
          documentId,
          ...(documentTypeItemId ? { documentTypeItemId } : {}),
        },
        headers: auth(token),
      },
    );
export const listClaimExpedient = (claimId: string, token: string) =>
  apiRequest<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient`,
    { headers: auth(token) },
  );
export function uploadClaimExpedientFiles(
  claimId: string,
  files: File[],
  documentTypeIds: string[],
  token: string,
) {
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  form.append("documentTypeIds", JSON.stringify(documentTypeIds));
  return apiUpload<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/files`,
    form,
    token,
  );
}
export const updateClaimExpedientDocument = (
  claimId: string,
  documentId: string,
  changes: {
    position?: number;
    includedInExpedient?: boolean;
    documentTypeItemId?: string | null;
  },
  token: string,
) =>
  apiRequest<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/documents/${encodeURIComponent(documentId)}`,
    { method: "PATCH", body: changes, headers: auth(token) },
  );
export const unlinkClaimExpedientDocument = (
  claimId: string,
  documentId: string,
  token: string,
) =>
  apiRequest<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE", headers: auth(token) },
  );
export const reorderClaimExpedientDocuments = (
  claimId: string,
  documentIds: string[],
  token: string,
) =>
  apiRequest<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/order`,
    { method: "PATCH", body: { documentIds }, headers: auth(token) },
  );
export const previewClaimExpedient = (
  claimId: string,
  manifest: ExpedientManifest,
  token: string,
) =>
  apiDownloadPost(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/preview`,
    manifest,
    token,
  );
export const generateClaimExpedient = (
  claimId: string,
  generationKey: string,
  manifest: ExpedientManifest,
  token: string,
) =>
  apiRequest<{ expedient: ClaimExpedient }>(
    `/api/claims/${encodeURIComponent(claimId)}/expedient/generate`,
    { method: "POST", body: { generationKey, manifest }, headers: auth(token) },
  );
export const downloadClaimExpedient = (documentId: string, token: string) =>
  apiDownload(
    `/api/documents/${encodeURIComponent(documentId)}/content`,
    token,
  );
export const recordReceipt =
  (
    claimId: string,
    input: { amount: string; receivedOn: string; reference?: string },
  ) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/receipts`,
      { method: "POST", body: input, headers: auth(token) },
    ).then(oneClaim);
export const listOwnPolicies = (token: string) =>
  apiRequest<{ policies: PolicySummary[] }>("/api/policies", {
    headers: auth(token),
  });
