import { apiRequest } from "./api";
import type { FinanceSummary } from "./financeService";

export interface InsuredDashboard {
  generatedAt: string;
  policies: {
    total: number;
    active: number;
    pendingAnalysis: number;
    missingRenewalDate: number;
    /** Ausente si el backend aún no se ha actualizado. */
    activeList?: Array<{
      id: string;
      policyType: string;
      insurerName: string | null;
      productName: string | null;
      policyNumberMasked: string;
      startDate: string | null;
      endDate: string | null;
      renewalDate: string | null;
    }>;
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
  library?: { total: number; policyDocuments?: number };
  /** Ausente si el backend aún no se ha actualizado. */
  claimsOverview?: { total: number; byStatus: Record<string, number> };
  claims: {
    total: number;
    byStatus: Record<string, number>;
    /** Ausente si el backend aún no se ha actualizado. */
    recent?: Array<{
      id: string;
      careLabel: string;
      status: string;
      trackingNumber: string | null;
      eventDate: string;
      amountRequested: string;
      amountReceived: string;
      currency: "CRC" | "USD";
    }>;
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
