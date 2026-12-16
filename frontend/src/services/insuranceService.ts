import { apiDownload, apiRequest, apiUpload } from "./api";

export type PolicyType = "medical" | "auto" | "life" | "travel" | "home";
export interface PolicyDocument {
  id: string;
  category: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}
export interface PolicyVersion {
  id: string;
  versionNumber: number;
  effectiveFrom: string | null;
  status: string;
  document: PolicyDocument;
}
export interface PolicySummary {
  id: string;
  policyType: PolicyType;
  policyNumberMasked: string;
  startDate: string | null;
  endDate: string | null;
  renewalDate: string | null;
  insurerName: string | null;
  insurerOrganizationId?: string | null;
  productName?: string | null;
  /** Moneda de la póliza, si el servidor la incluye en el listado. */
  currency?: string | null;
  status: string;
  currentVersion: PolicyVersion | null;
  createdAt: string;
}
export interface PolicyDetail extends PolicySummary {
  policyNumber: string | null;
  insurerOrganizationId: string | null;
  insuranceProductId: string | null;
  premiumAmount: string | null;
  currency: string | null;
  paymentFrequency: string | null;
  notes: string | null;
  versions: PolicyVersion[];
  contractDocuments?: ContractDocument[];
}
export interface ContractDocument {
  id: string;
  documentId: string;
  documentType: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  confirmationStatus: string;
  sourceType: string;
  document: { id: string; filename: string; sha256: string; status: string };
}
export interface ContractBenefit {
  id: string;
  benefitKey: string;
  name: string;
  selectionState: string;
  plan: string | null;
  service?: string | null;
  unit?: string | null;
  limitAmount: string | null;
  sublimitAmount?: string | null;
  deductibleAmount?: string | null;
  copayAmount?: string | null;
  coinsurancePercent?: string | null;
  coveragePercent?: string | null;
  frequency?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  currency: string | null;
  sourceContractDocumentId: string;
  sourcePage: number;
  sourceQuote: string;
}
export interface BenefitResolution {
  sources: {
    status: string;
    conflicts: Array<{ documentIds: string[]; reason: string }>;
    uncertain: Array<{ id: string; reason: string }>;
  };
  benefits: Array<{
    benefitKey: string;
    status: string;
    contracted: ContractBenefit | null;
    citation?: {
      documentName: string | null;
      page: number;
      quote: string;
      effectiveFrom: string | null;
      effectiveTo: string | null;
    } | null;
    guidance?: Array<{
      kind: "coverage" | "exclusions";
      statement: string;
      citations: Array<{
        title: string;
        pageNumber: number | null;
        quote: string;
      }>;
    }>;
    offered: ContractBenefit[];
    conditions?: Array<{
      id: string;
      clauseType: string;
      title: string;
      sectionRef: string | null;
      sourcePage: number;
      sourceQuote: string;
      documentName?: string | null;
    }>;
    tracking?: { registeredCount: number; quantityUsed: string } | null;
  }>;
  guidance?: Array<{
    kind: "coverage" | "exclusions";
    status: string;
    stale: boolean;
    mode: "simulated" | "live" | "none" | null;
    data: {
      points: Array<{
        statement: string;
        citations: Array<{
          id: string;
          title: string;
          pageNumber: number | null;
          quote: string;
        }>;
      }>;
    } | null;
  }>;
}
export interface BenefitUsage {
  id: string;
  benefitId: string;
  usedOn: string;
  quantity: string;
  amountPaid: string | null;
  currency: "CRC" | "USD" | null;
  provider: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface BenefitUsageInput {
  usedOn: string;
  quantity: string;
  amountPaid?: string;
  currency?: "CRC" | "USD";
  provider?: string;
  notes?: string;
}
const benefitUsagePath = (policyId: string, benefitId: string) =>
  `/api/policies/${encodeURIComponent(policyId)}/benefits/${encodeURIComponent(benefitId)}/usages`;
export const listBenefitUsages = (
  policyId: string,
  benefitId: string,
  token: string,
) =>
  apiRequest<{ usages: BenefitUsage[] }>(
    benefitUsagePath(policyId, benefitId),
    { headers: { Authorization: `Bearer ${token}` } },
  );
export const createBenefitUsage = (
  policyId: string,
  benefitId: string,
  input: BenefitUsageInput & { clientKey: string },
  token: string,
) =>
  apiRequest<{ usage: BenefitUsage }>(benefitUsagePath(policyId, benefitId), {
    method: "POST",
    body: input,
    headers: { Authorization: `Bearer ${token}` },
  });
export const updateBenefitUsage = (
  policyId: string,
  benefitId: string,
  usageId: string,
  input: BenefitUsageInput,
  token: string,
) =>
  apiRequest<{ usage: BenefitUsage }>(
    `${benefitUsagePath(policyId, benefitId)}/${encodeURIComponent(usageId)}`,
    {
      method: "PATCH",
      body: input,
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export const deleteBenefitUsage = (
  policyId: string,
  benefitId: string,
  usageId: string,
  token: string,
) =>
  apiRequest<void>(
    `${benefitUsagePath(policyId, benefitId)}/${encodeURIComponent(usageId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
  );
export interface ContractClause {
  id: string;
  sourceContractDocumentId: string;
  clauseKey: string;
  clauseType: string;
  title: string;
  sectionRef: string | null;
  sourcePage: number;
  sourceQuote: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  evidenceStatus: string;
  sourceType: string;
  analysisRunId: string | null;
}
export interface ContractPolicyReaderResult {
  status: string;
  sourceDocumentId?: string;
  runId: string;
  mode: string;
  sourceCount?: number;
  excludedDocuments?: number;
  summary: Array<{ statement: string; pages: number[] }>;
  clauses: ContractClause[];
}
export interface ContractClauseResolution {
  sources: {
    status: string;
    conflicts: Array<{ documentIds: string[]; reason: string }>;
  };
  clauses: Array<{
    clauseKey: string;
    status: string;
    effective: ContractClause[];
    overridden: ContractClause[];
  }>;
}
export interface PolicyInput {
  policyType: PolicyType;
  policyNumber?: string;
  insurerOrganizationId?: string;
  insuranceProductId?: string;
  startDate?: string;
  endDate?: string;
  renewalDate?: string;
  premiumAmount?: string;
  currency?: string;
  paymentFrequency?: string;
  notes?: string;
}

export interface InsuranceProductSummary {
  id: string;
  organizationId: string;
  organizationName: string;
  policyType: PolicyType;
  name: string;
  productCode: string;
  category?: { id: string; label: string } | null;
  isActive: boolean;
  termsVersions: Array<{
    id: string;
    versionNumber: number;
    effectiveFrom: string;
    status: string;
    document: PolicyDocument;
  }>;
}

export const listPolicies = (token: string) =>
  apiRequest<{ policies: PolicySummary[] }>("/api/policies", {
    headers: { Authorization: `Bearer ${token}` },
  });
export const getPolicy = (id: string, token: string) =>
  apiRequest<{ policy: PolicyDetail }>(
    `/api/policies/${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
export const listInsuranceProducts = (token: string) =>
  apiRequest<{ products: InsuranceProductSummary[] }>(
    "/api/insurance-products",
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export function createPolicy(input: PolicyInput, file: File, token: string) {
  const form = new FormData();
  Object.entries(input).forEach(([key, value]) => {
    if (value !== undefined && value !== "") form.append(key, value);
  });
  form.append("file", file);
  return apiUpload<{
    policy: { id: string; versionId: string; status: string };
  }>("/api/policies", form, token);
}
export const updatePolicyMetadata = (
  id: string,
  input: {
    policyNumber?: string;
    startDate?: string;
    endDate?: string;
    renewalDate?: string;
  },
  token: string,
) =>
  apiRequest<{ policy: PolicyDetail }>(
    `/api/policies/${encodeURIComponent(id)}/metadata`,
    {
      method: "PATCH",
      body: input,
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export function addPolicyVersion(
  id: string,
  effectiveFrom: string,
  file: File,
  token: string,
) {
  const form = new FormData();
  form.append("effectiveFrom", effectiveFrom);
  form.append("file", file);
  return apiUpload<{ version: { id: string; status: string } }>(
    `/api/policies/${encodeURIComponent(id)}/versions`,
    form,
    token,
  );
}
export function addContractDocument(
  policyId: string,
  input: { documentType: string; effectiveFrom?: string; effectiveTo?: string },
  file: File,
  token: string,
) {
  const form = new FormData();
  form.append("documentType", input.documentType);
  if (input.effectiveFrom) form.append("effectiveFrom", input.effectiveFrom);
  if (input.effectiveTo) form.append("effectiveTo", input.effectiveTo);
  form.append("file", file);
  return apiUpload<{ document: ContractDocument }>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-documents`,
    form,
    token,
  );
}
export const confirmContractDocument = (
  policyId: string,
  documentId: string,
  pageNumber: number,
  quote: string,
  token: string,
) =>
  apiRequest<{ document: ContractDocument }>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-documents/${encodeURIComponent(documentId)}/confirm`,
    {
      method: "POST",
      body: { pageNumber, quote },
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export const addPolicyBenefit = (
  policyId: string,
  input: Record<string, unknown>,
  token: string,
) =>
  apiRequest<{ benefit: ContractBenefit }>(
    `/api/policies/${encodeURIComponent(policyId)}/benefits`,
    {
      method: "POST",
      body: input,
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export const resolvePolicyBenefits = (
  policyId: string,
  asOf: string,
  token: string,
) =>
  apiRequest<BenefitResolution>(
    `/api/policies/${encodeURIComponent(policyId)}/benefits/resolution?asOf=${encodeURIComponent(asOf)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
export const addPolicyContractClause = (
  policyId: string,
  input: Record<string, unknown>,
  token: string,
) =>
  apiRequest<{ clause: ContractClause }>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-clauses`,
    {
      method: "POST",
      body: input,
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export const resolvePolicyContractClauses = (
  policyId: string,
  asOf: string,
  token: string,
) =>
  apiRequest<ContractClauseResolution>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-clauses/resolution?asOf=${encodeURIComponent(asOf)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
export const listPolicyContractClauses = (policyId: string, token: string) =>
  apiRequest<{ clauses: ContractClause[] }>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-clauses`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
export const analyzePolicyContractDocument = (
  policyId: string,
  documentId: string,
  token: string,
) =>
  apiRequest<ContractPolicyReaderResult>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-documents/${encodeURIComponent(documentId)}/analyze`,
    { method: "POST", body: {}, headers: { Authorization: `Bearer ${token}` } },
  );
export const analyzePolicyContractExpedient = (
  policyId: string,
  token: string,
) =>
  apiRequest<
    ContractPolicyReaderResult & {
      sourceCount: number;
      excludedDocuments?: number;
    }
  >(
    `/api/policies/${encodeURIComponent(policyId)}/contract-documents/analyze`,
    { method: "POST", body: {}, headers: { Authorization: `Bearer ${token}` } },
  );
export const confirmPolicyReaderClause = (
  policyId: string,
  clauseId: string,
  token: string,
) =>
  apiRequest<{ clause: ContractClause }>(
    `/api/policies/${encodeURIComponent(policyId)}/contract-clauses/${encodeURIComponent(clauseId)}/confirm`,
    { method: "POST", body: {}, headers: { Authorization: `Bearer ${token}` } },
  );
export const confirmPolicyVersion = (
  policyId: string,
  versionId: string,
  token: string,
) =>
  apiRequest<{ version: { id: string; status: string } }>(
    `/api/policies/${encodeURIComponent(policyId)}/versions/${encodeURIComponent(versionId)}/confirm`,
    { method: "POST", body: {}, headers: { Authorization: `Bearer ${token}` } },
  );
export const downloadPolicyVersion = (
  policyId: string,
  versionId: string,
  token: string,
) =>
  apiDownload(
    `/api/policies/${encodeURIComponent(policyId)}/versions/${encodeURIComponent(versionId)}/content`,
    token,
  );

export interface ManagedDocument {
  id: string;
  classification: string;
  category: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  status: string;
  processingStatus: string | null;
  createdAt: string;
}
export const listDocuments = (token: string) =>
  apiRequest<{ documents: ManagedDocument[] }>("/api/documents", {
    headers: { Authorization: `Bearer ${token}` },
  });
export function uploadPrivateDocument(
  category: "personal_private" | "institutional",
  file: File,
  token: string,
) {
  const form = new FormData();
  form.append("category", category);
  form.append("file", file);
  return apiUpload<{ document: ManagedDocument }>(
    "/api/documents",
    form,
    token,
  );
}
export const downloadDocument = (id: string, token: string) =>
  apiDownload(`/api/documents/${encodeURIComponent(id)}/content`, token);

export function createInsuranceProduct(
  input: {
    policyType: PolicyType;
    name: string;
    productCode: string;
    categoryItemId?: string;
  },
  token: string,
) {
  return apiRequest<{
    product: Omit<
      InsuranceProductSummary,
      "termsVersions" | "organizationName"
    >;
  }>("/api/organizations/current/insurance-products", {
    method: "POST",
    body: input,
    headers: { Authorization: `Bearer ${token}` },
  });
}
/** El tipo y el código no se editan: el servidor rechaza cualquier otro campo. */
export interface InsuranceProductUpdate {
  name?: string;
  categoryItemId?: string | null;
  isActive?: boolean;
}
export const updateInsuranceProduct = (
  productId: string,
  input: InsuranceProductUpdate,
  token: string,
) =>
  apiRequest<{
    product: Omit<
      InsuranceProductSummary,
      "termsVersions" | "organizationName"
    >;
  }>(
    `/api/organizations/current/insurance-products/${encodeURIComponent(productId)}`,
    {
      method: "PATCH",
      body: input,
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export function addProductTerms(
  productId: string,
  effectiveFrom: string,
  file: File,
  token: string,
) {
  const form = new FormData();
  form.append("effectiveFrom", effectiveFrom);
  form.append("file", file);
  return apiUpload<{
    version: {
      id: string;
      versionNumber: number;
      status: string;
      needsReview: boolean;
    };
  }>(
    `/api/organizations/current/insurance-products/${encodeURIComponent(productId)}/terms`,
    form,
    token,
  );
}
export const publishProductTerms = (
  productId: string,
  versionId: string,
  token: string,
) =>
  apiRequest<{ version: { id: string; status: string } }>(
    `/api/organizations/current/insurance-products/${encodeURIComponent(productId)}/terms/${encodeURIComponent(versionId)}/publish`,
    { method: "POST", body: {}, headers: { Authorization: `Bearer ${token}` } },
  );
export const downloadProductTerms = (
  productId: string,
  versionId: string,
  token: string,
) =>
  apiDownload(
    `/api/insurance-products/${encodeURIComponent(productId)}/terms/${encodeURIComponent(versionId)}/content`,
    token,
  );

/** Vínculo explícito de una póliza con una aseguradora; exige `consent: true`. */
export const linkPolicyInsurer = (
  id: string,
  input: { insurerOrganizationId: string; insuranceProductId: string },
  token: string,
) =>
  apiRequest<{ policy: PolicyDetail }>(
    `/api/policies/${encodeURIComponent(id)}/insurer`,
    {
      method: "PUT",
      body: { ...input, consent: true },
      headers: { Authorization: `Bearer ${token}` },
    },
  );
export const unlinkPolicyInsurer = (id: string, token: string) =>
  apiRequest<{ policy: PolicyDetail }>(
    `/api/policies/${encodeURIComponent(id)}/insurer`,
    { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
  );
