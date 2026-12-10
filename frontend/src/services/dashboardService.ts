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
  /** Legacy shape retained for the standalone summary component; the dashboard no longer renders it. */
  notifications: {
    available: boolean;
    items: import("./notificationService").AppNotification[];
    reason: string;
  };
  documents: { total: number };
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
