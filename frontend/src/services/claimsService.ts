import { apiRequest } from "./api";
import {
  AI_TIMEOUT_MS,
  type Answer,
  type DocumentCheckReply,
} from "./intelligenceService";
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
export const attachClaimDocument =
  (claimId: string, documentId: string) => (token: string) =>
    apiRequest<{ claim: ClaimTracking }>(
      `/api/claims/${encodeURIComponent(claimId)}/documents`,
      { method: "POST", body: { documentId }, headers: auth(token) },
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
export const checkClaimDocuments =
  (
    claimId: string,
    items: Array<{ requirementClauseId: string; documentId: string | null }>,
  ) =>
  (token: string) =>
    apiRequest<DocumentCheckReply>(
      `/api/ai/claims/${encodeURIComponent(claimId)}/document-check`,
      {
        method: "POST",
        body: { items },
        headers: auth(token),
        timeoutMs: AI_TIMEOUT_MS,
      },
    );
export const askClaimAssistant =
  (claimId: string, question: string) => (token: string) =>
    apiRequest<Answer>(
      `/api/ai/claims/${encodeURIComponent(claimId)}/assistant`,
      {
        method: "POST",
        body: { question },
        headers: auth(token),
        timeoutMs: AI_TIMEOUT_MS,
      },
    );
