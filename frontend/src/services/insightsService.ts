// Análisis con IA presentados dentro de cada módulo (docs/arquitectura/28 §7).
// Los GET solo leen lo guardado: nunca llaman al modelo. Los POST son siempre acciones
// explícitas del titular y por eso no se repiten solos (`authorized(..., { safeToRepeat: false })`).
import { apiRequest, type HttpMethod } from "./api";
import type { AssistanceContact } from "./assistanceService";
import { AI_TIMEOUT_MS } from "./intelligenceService";
import type {
  ClaimOrientation,
  ClaimRequirementsSummary,
  CostData,
  CostEstimateHistoryItem,
  CostEstimateInput,
  DocumentCheckData,
  DocumentInsightItem,
  FinanceInsightFilters,
  FinancialData,
  GuidanceData,
  InsightView,
  PolicyFallbackData,
  ProfileData,
} from "../types/insights";

function call<T>(
  token: string,
  path: string,
  method: HttpMethod = "GET",
  body?: unknown,
  timeoutMs?: number,
) {
  return apiRequest<T>(path, {
    method,
    body,
    timeoutMs,
    headers: { Authorization: `Bearer ${token}` },
  });
}
const id = encodeURIComponent;
const query = (filters: object) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(
    ([key, value]) =>
      typeof value === "string" && value && params.set(key, value),
  );
  const search = params.toString();
  return search ? `?${search}` : "";
};

export type InsurerContact = Omit<AssistanceContact, "isActive"> & {
  providerName: string;
};

export interface PolicyInsights {
  policyVersion: { id: string; versionNumber: number };
  analysis: { status: string; confirmed: boolean; errorCode: string | null };
  coverage: InsightView<ProfileData>;
  exclusions: InsightView<ProfileData>;
  fallback?: PolicyFallbackData | null;
}
export interface ClaimInsights {
  /** Requisitos y pasos sin modelo; ausente con un backend sin actualizar. */
  orientation?: ClaimOrientation | null;
  documentCheck: InsightView<DocumentCheckData>;
  guidance: InsightView<GuidanceData>;
  /** Contactos vigentes de la aseguradora de la póliza del trámite (no proceden del análisis). */
  contacts?: InsurerContact[];
}
export interface FinanceInsights {
  filters: FinanceInsightFilters;
  insights: InsightView<FinancialData>;
  cached?: boolean;
}
export interface CostEstimateReply {
  estimate: InsightView<CostData>;
  cached: boolean;
}

const policyPath = (policyId: string, versionId: string) =>
  `/api/policies/${id(policyId)}/versions/${id(versionId)}/insights`;

export const getPolicyInsights = (
  token: string,
  policyId: string,
  versionId: string,
) => call<PolicyInsights>(token, policyPath(policyId, versionId));
export const refreshPolicyInsights = (
  token: string,
  policyId: string,
  versionId: string,
) =>
  call<Pick<PolicyInsights, "coverage" | "exclusions">>(
    token,
    `${policyPath(policyId, versionId)}/refresh`,
    "POST",
    {},
    AI_TIMEOUT_MS,
  );

export const estimateCost = (
  token: string,
  policyId: string,
  input: CostEstimateInput,
) =>
  call<CostEstimateReply>(
    token,
    `/api/policies/${id(policyId)}/cost-estimate`,
    "POST",
    input,
    AI_TIMEOUT_MS,
  );
export const listCostEstimates = (token: string, policyId: string) =>
  call<{ estimates: CostEstimateHistoryItem[] }>(
    token,
    `/api/policies/${id(policyId)}/cost-estimates`,
  );

export const getClaimInsights = (token: string, claimId: string) =>
  call<ClaimInsights>(token, `/api/claims/${id(claimId)}/insights`);
export const refreshClaimInsights = (token: string, claimId: string) =>
  call<ClaimInsights>(
    token,
    `/api/claims/${id(claimId)}/insights/refresh`,
    "POST",
    {},
    AI_TIMEOUT_MS,
  );

export const getDocumentInsights = (token: string) =>
  call<{
    items: DocumentInsightItem[];
    claimRequirements?: ClaimRequirementsSummary[];
  }>(token, "/api/documents/insights");

export const getFinanceInsights = (
  token: string,
  filters: FinanceInsightFilters = {},
) => call<FinanceInsights>(token, `/api/finance/insights${query(filters)}`);
export const requestFinanceInsights = (
  token: string,
  filters: FinanceInsightFilters = {},
) =>
  call<FinanceInsights>(
    token,
    "/api/finance/insights",
    "POST",
    filters,
    AI_TIMEOUT_MS,
  );
