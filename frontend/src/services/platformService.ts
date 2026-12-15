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
function queryString(filters: object) {
  const query = new URLSearchParams(
    Object.entries(filters)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  return query ? `?${query}` : "";
}

export const listAutomationRuns = (
  token: string,
  filters: {
    workflow?: AutomationWorkflow | "";
    status?: AutomationRunStatus | "";
    page?: number;
    pageSize?: number;
  } = {},
) =>
  apiRequest<AutomationRunPage>(
    `/api/admin/automation-runs${queryString(filters)}`,
    { headers: auth(token) },
  );

export type AuditOutcome = "success" | "denied" | "failure";
export type AuditAction =
  | "auth.login"
  | "auth.logout"
  | "auth.refresh_reuse"
  | "auth.password_reset.completed"
  | "auth.registered"
  | "auth.email_verified"
  | "access.user_updated"
  | "admin.user_lookup"
  | "organization.created"
  | "organization.status_changed"
  | "privacy.consent_changed"
  | "privacy.request_created"
  | "privacy.request_cancelled"
  | "privacy.request_transitioned"
  | "privacy.exported"
  | "privacy.rectified"
  | "account.deletion.requested"
  | "account.deletion.reauth_denied"
  | "account.deletion.failed"
  | "account.deletion.completed"
  | "account.deletion.notice"
  | "catalog.item_created"
  | "catalog.item_updated"
  | "document.consolidated";
export interface AuditLogEntry {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: AuditAction;
  outcome: AuditOutcome;
  resourceType: string | null;
  resourceId: string | null;
  organizationId: string | null;
  correlationId: string | null;
  detailCode: string | null;
}
export interface AuditLogPage {
  items: AuditLogEntry[];
  page: number;
  pageSize: number;
  total: number;
}
export interface AuditLogFilters {
  action?: AuditAction | "";
  outcome?: AuditOutcome | "";
  actorId?: string;
  /** ISO 8601. */
  from?: string;
  to?: string;
}
export const listAuditLogs = (
  token: string,
  filters: AuditLogFilters & { page?: number; pageSize?: number } = {},
) =>
  apiRequest<AuditLogPage>(`/api/admin/audit-logs${queryString(filters)}`, {
    headers: auth(token),
  });

export type IntegrationService = "deepseek" | "resend" | "n8n";
export type IntegrationMode = "disabled" | "simulated" | "live";
export type IntegrationOutcome = "success" | "failure" | "blocked";
export type IntegrationState =
  | "disabled"
  | "simulated"
  | "operational"
  | "error"
  | "no_evidence"
  | "unknown";
export interface IntegrationStatus {
  service: IntegrationService;
  configured: boolean;
  mode: IntegrationMode;
  credentialPresent: boolean;
  deliveryWebhookEnabled?: boolean;
  state: IntegrationState;
  lastSuccessAt: string | null;
  lastIssue: {
    at: string;
    outcome: "failure" | "blocked";
    errorCode: string;
    operation: string;
    mode: IntegrationMode;
  } | null;
  last30Days: Record<IntegrationOutcome, number> | null;
}
export interface IntegrationEvent {
  id: string;
  service: IntegrationService;
  operation: string;
  mode: IntegrationMode;
  outcome: IntegrationOutcome;
  errorCode: string | null;
  correlationId: string;
  createdAt: string;
}
export interface IntegrationEventPage {
  items: IntegrationEvent[];
  page: number;
  pageSize: number;
  total: number;
}
export interface IntegrationEventFilters {
  service?: IntegrationService | "";
  outcome?: IntegrationOutcome | "";
}
export const listIntegrations = (token: string) =>
  apiRequest<{ integrations: IntegrationStatus[] }>("/api/admin/integrations", {
    headers: auth(token),
  });
export const listIntegrationEvents = (
  token: string,
  filters: IntegrationEventFilters & { page?: number; pageSize?: number } = {},
) =>
  apiRequest<IntegrationEventPage>(
    `/api/admin/integrations/events${queryString(filters)}`,
    { headers: auth(token) },
  );

export type AiEngineWindow = 1 | 7 | 30;
export interface AiEngineAgent {
  agent: string;
  label: string;
  kind: "model" | "hybrid";
  runs: number;
  succeeded: number;
  failed: number;
  successRate: number | null;
  origin: { live: number; simulated: number };
  durationMs: { p50: number | null; p95: number | null };
  tokens: { input: number; output: number };
  costUsd: string;
  stopReasons: Record<string, number>;
  errorCodes: Array<{ code: string; count: number }>;
  tools: Array<{ tool: string; calls: number; failed: number }>;
  jobs: {
    byStatus: Record<string, number>;
    skipReasons: Record<string, number>;
    byTrigger: Record<string, number>;
  };
}
export interface AiEngineOverview {
  windowDays: AiEngineWindow;
  provider: {
    configured: "deepseek" | "simulated" | "disabled";
    mode: "live" | "simulated" | "disabled";
    realExecution?: "off" | "manual" | "automatic";
  };
  budget: {
    limitUsd: string;
    committedUsd: string;
    remainingUsd: string;
    autoReservePct: number;
  };
  queue: {
    queued: number;
    running: number;
    orphanedRecovered: number;
    oldestQueuedAgeSec: number | null;
  };
  agents: AiEngineAgent[];
  privacy: string;
}
export const getAiEngineOverview = (token: string, days: AiEngineWindow) =>
  apiRequest<AiEngineOverview>(
    `/api/admin/ai-engine?days=${encodeURIComponent(String(days))}`,
    { headers: auth(token) },
  );
