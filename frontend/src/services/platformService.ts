import { apiRequest } from "./api";
export interface PlatformOverview {
  users: { byRole: Record<string, number>; byStatus: Record<string, number> };
  organizations: { byStatus: Record<string, number> };
  privacyRequests: { byStatus: Record<string, number> };
  services: {
    database: string;
    email: string;
    n8n: string;
    aiProvider: string;
  };
  aiConsumption: {
    budgetLimitUsd: string;
    committedUsd: string;
    attempts: number;
  };
  security: string[];
  audit: { available: boolean; reason: string };
  privacy: string;
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
export const getPlatformOverview = (token: string) =>
  apiRequest<{ dashboard: PlatformOverview }>("/api/admin/dashboard", {
    headers: auth(token),
  });
export const listOrganizations = (token: string) =>
  apiRequest<{
    organizations: Array<{
      id: string;
      name: string;
      legalId: string;
      isActive: boolean;
    }>;
  }>("/api/admin/organizations", { headers: auth(token) });
export const createOrganization = (
  token: string,
  input: { name: string; legalId: string },
) =>
  apiRequest("/api/admin/organizations", {
    method: "POST",
    body: input,
    headers: auth(token),
  });
export const updateOrganization = (
  token: string,
  id: string,
  isActive: boolean,
) =>
  apiRequest(`/api/admin/organizations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { isActive },
    headers: auth(token),
  });
export const findUser = (token: string, email: string) =>
  apiRequest<{
    user: {
      id: string;
      fullName: string;
      email: string;
      role: string;
      status: string;
      organizationId: string | null;
    };
  }>(`/api/admin/users?email=${encodeURIComponent(email)}`, {
    headers: auth(token),
  });
export const assignUserAccess = (
  token: string,
  userId: string,
  role: "insured" | "insurer_manager",
  organizationId: string | null,
) =>
  apiRequest(`/api/admin/users/${encodeURIComponent(userId)}/access`, {
    method: "PUT",
    body: role === "insurer_manager" ? { role, organizationId } : { role },
    headers: auth(token),
  });
export const listPrivacyRequests = (token: string) =>
  apiRequest<{
    requests: Array<{
      id: string;
      requestType: string;
      status: string;
      createdAt: string;
    }>;
  }>("/api/admin/privacy-requests", { headers: auth(token) });
export const updatePrivacyRequest = (
  token: string,
  id: string,
  status: "in_review" | "completed" | "rejected",
) =>
  apiRequest(`/api/admin/privacy-requests/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { status },
    headers: auth(token),
  });

export type AutomationWorkflow =
  "policy-processing" | "claim-deadlines" | "policy-renewals";
export type AutomationRunStatus = "running" | "succeeded" | "failed";
export type EmailMode = "disabled" | "simulated" | "resend";
export interface AutomationRun {
  id: string;
  workflow: AutomationWorkflow;
  status: AutomationRunStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  correlationId: string | null;
  errorCode: string | null;
  result: {
    selected: number;
    created: number;
    duplicates: number;
    emails: { sent: number; failed: number; skipped: number };
    emailMode: EmailMode;
  } | null;
}
export interface EmailDelivery {
  pending: number;
  accepted: number;
  delivered: number;
  failed: number;
  disabled: number;
  simulated: number;
}
export interface AutomationRunPage {
  items: AutomationRun[];
  page: number;
  pageSize: number;
  total: number;
  emailDelivery: EmailDelivery;
}
/** Los filtros vacíos no se envían: la API solo recibe los parámetros elegidos. */
export const listAutomationRuns = (
  token: string,
  filters: {
    workflow?: AutomationWorkflow | "";
    status?: AutomationRunStatus | "";
    page?: number;
    pageSize?: number;
  } = {},
) => {
  const query = new URLSearchParams(
    Object.entries(filters)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  return apiRequest<AutomationRunPage>(
    `/api/admin/automation-runs${query ? `?${query}` : ""}`,
    { headers: auth(token) },
  );
};
