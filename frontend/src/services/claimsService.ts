import { apiDownload, apiDownloadPost, apiRequest, apiUpload } from "./api";
import type { PolicySummary } from "./insuranceService";

export type ClaimStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "information_required"
  | "approved"
  | "partially_approved"
  | "rejected"
  | "paid"
  | "closed";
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
export interface ClaimFilters {
  status?: ClaimStatus;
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
export const listClaims = (token: string, filters: ClaimFilters = {}) =>
  apiRequest<{ claims: ClaimTracking[] }>(`/api/claims${query(filters)}`, {
    headers: auth(token),
  });
export const getClaims = listClaims;
export const createClaim =
  (input: {
    policyId: string;
    claimType: "reimbursement" | "indemnity";
    title: string;
    description?: string;
    eventDate: string;
    nextDeadline?: string;
    amountRequested: string;
    currency: string;
    externalReference?: string;
  }) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>("/api/claims", {
      method: "POST",
      body: input,
      headers: auth(token),
    });
export const updateClaim =
  (id: string, input: Record<string, unknown>) => (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(id)}`,
      { method: "PATCH", body: input, headers: auth(token) },
    );
export const fulfillRequirement =
  (claimId: string, requirementId: string, fulfilled: boolean) =>
  (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/requirements/${encodeURIComponent(requirementId)}`,
      { method: "PATCH", body: { fulfilled }, headers: auth(token) },
    );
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
    );
export const listOwnPolicies = (token: string) =>
  apiRequest<{ policies: PolicySummary[] }>("/api/policies", {
    headers: auth(token),
  });
