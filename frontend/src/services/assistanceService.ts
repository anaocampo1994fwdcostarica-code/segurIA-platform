import { apiRequest } from "./api";
import type { PolicyType } from "./insuranceService";

export interface AssistanceContact {
  id: string;
  dataOrigin: "institutional" | "synthetic";
  isActive: boolean;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  source: {
    name: string;
    url: string | null;
    updatedAt: string;
    verifiedAt: string;
  };
}
export interface AssistanceProvider {
  id: string;
  dataOrigin: "institutional" | "synthetic";
  organizationId: string;
  organizationName?: string | null;
  name: string;
  category: string;
  policyType?: PolicyType | null;
  details?: {
    provinceCode?: string | null;
    cantonCode?: string | null;
    districtCode?: string | null;
    address?: string | null;
    hours?: string | null;
    website?: string | null;
    paymentMode?: "direct" | "reimbursement" | "both" | "unknown";
    appointmentRequired?: boolean | null;
    preauthorization?: string | null;
    requirements?: string | null;
    plans?: string[];
    recognizedRate?: {
      amount: number;
      currency: "CRC" | "USD";
      effectiveUntil: string;
    } | null;
  };
  specialty: string | null;
  services: string[];
  location: string | null;
  serviceArea: string | null;
  visibility: string;
  status: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  source: {
    name: string;
    url: string | null;
    updatedAt: string;
    verifiedAt: string;
  };
  contacts: AssistanceContact[];
}
export interface AssistanceOverview {
  emergency: { country: "CR"; number: "911"; instruction: string };
  policyTypes: Array<{ type: PolicyType; hasPolicy: boolean }>;
  policies: Array<{
    id: string;
    policyType: PolicyType;
    insurerName: string | null;
    status: string;
  }>;
  guides: Array<{
    id: string;
    title: string;
    content: string;
    articleType: string;
    policyType: PolicyType | null;
    source: {
      name: string;
      publisher: string;
      referenceUrl: string | null;
      verifiedAt: string;
    } | null;
  }>;
  providers: AssistanceProvider[];
  limitations: string[];
}
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const getAssistance = (token: string, policyType?: PolicyType) =>
  apiRequest<{ overview: AssistanceOverview }>(
    `/api/assistance${policyType ? `?policyType=${policyType}` : ""}`,
    { headers: bearer(token) },
  );
export const getProviders = (
  token: string,
  filters: {
    category?: string;
    q?: string;
    service?: string;
    policyType?: PolicyType;
  } = {},
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value)) as Array<
      [string, string]
    >,
  );
  return apiRequest<{ providers: AssistanceProvider[] }>(
    `/api/providers${query.size ? `?${query}` : ""}`,
    { headers: bearer(token) },
  );
};
export const listManagedProviders = (token: string) =>
  apiRequest<{ providers: AssistanceProvider[] }>(
    "/api/organizations/current/providers",
    { headers: bearer(token) },
  );
export const createProvider = (token: string, input: Record<string, unknown>) =>
  apiRequest<{ provider: AssistanceProvider }>(
    "/api/organizations/current/providers",
    { method: "POST", body: input, headers: bearer(token) },
  );
export const updateProvider = (
  token: string,
  id: string,
  input: Record<string, unknown>,
) =>
  apiRequest<{ provider: AssistanceProvider }>(
    `/api/organizations/current/providers/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, headers: bearer(token) },
  );
export const createProviderContact = (
  token: string,
  id: string,
  input: Record<string, unknown>,
) =>
  apiRequest<{ contact: AssistanceContact }>(
    `/api/organizations/current/providers/${encodeURIComponent(id)}/contacts`,
    { method: "POST", body: input, headers: bearer(token) },
  );
export const updateProviderContact = (
  token: string,
  providerId: string,
  contactId: string,
  input: Record<string, unknown>,
) =>
  apiRequest<{ contact: AssistanceContact }>(
    `/api/organizations/current/providers/${encodeURIComponent(providerId)}/contacts/${encodeURIComponent(contactId)}`,
    { method: "PATCH", body: input, headers: bearer(token) },
  );
