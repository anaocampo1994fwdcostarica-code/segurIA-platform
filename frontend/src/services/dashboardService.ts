import { apiRequest } from "./api";
import type { FinanceSummary } from "./financeService";
import type { AppNotification } from "./notificationService";

export interface InsuredDashboard {
  generatedAt: string;
  policies: {
    total: number;
    active: number;
    pendingAnalysis: number;
    upcomingRenewals: Array<{
      id: string;
      policyType: string;
      insurerName: string | null;
      renewalDate: string;
    }>;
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
  };
  finance: FinanceSummary;
  notifications: {
    available: boolean;
    items: AppNotification[];
    reason: string;
  };
  quickLinks: Array<{ label: string; href: string }>;
  ai: { automaticRequests: false };
}

export const getInsuredDashboard = (token: string) =>
  apiRequest<{ dashboard: InsuredDashboard }>("/api/dashboard", {
    headers: { Authorization: `Bearer ${token}` },
  });
