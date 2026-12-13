import { apiRequest } from "./api";
import type { FinanceSummary } from "./financeService";

export interface InsuredDashboard {
  generatedAt: string;
  policies: {
    total: number;
    active: number;
    pendingAnalysis: number;
    missingRenewalDate: number;
    upcomingRenewals: Array<{
      id: string;
      policyType: string;
      insurerName: string | null;
      renewalDate: string;
      daysRemaining: number;
      status: string;
    }>;
  };
  documents: { total: number };
  /** Ausente si el backend aún no se ha actualizado. */
  library?: { total: number };
  /** Ausente si el backend aún no se ha actualizado. */
  claimsOverview?: { total: number; byStatus: Record<string, number> };
  claims: {
    total: number;
    byStatus: Record<string, number>;
    upcomingDeadlines: Array<{
      id: string;
      title: string;
      status: string;
      nextDeadline: string;
      currency: string;
    }>;
    pendingRequirements: Array<{
      claimId: string;
      claimTitle: string;
      claimStatus: string;
      requirementId: string;
      title: string;
    }>;
    activeFollowUps: Array<{
      id: string;
      title: string;
      status: string;
      nextDeadline: string | null;
    }>;
    informationRequired: Array<{
      id: string;
      title: string;
      status: string;
      nextDeadline: string | null;
    }>;
    receiptsToConfirm: Array<{
      id: string;
      title: string;
      status: string;
      amountApproved: string | null;
      amountReceived: string;
      currency: string;
    }>;
  };
  finance: FinanceSummary;
  quickLinks: Array<{ label: string; href: string }>;
  ai: { automaticRequests: false };
}

export const getInsuredDashboard = (token: string) =>
  apiRequest<{ dashboard: InsuredDashboard }>("/api/dashboard", {
    headers: { Authorization: `Bearer ${token}` },
  });
