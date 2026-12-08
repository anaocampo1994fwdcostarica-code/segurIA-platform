import { apiRequest } from "./api";
import type { AssistanceProvider } from "./assistanceService";
import type { InsuranceProductSummary } from "./insuranceService";
export interface BusinessDashboard {
  organization: { id: string; name: string; isActive: boolean } | null;
  products: { total: number; active: number; items: InsuranceProductSummary[] };
  providers: { total: number; active: number; items: AssistanceProvider[] };
  knowledge: { total: number; published: number };
  statistics:
    | {
        available: true;
        minimumCohort: number;
        insuredCount: number;
        policyCount: number;
      }
    | { available: false; minimumCohort: number; reason: string };
  privacy: string;
}
export const getBusinessDashboard = (token: string) =>
  apiRequest<{ dashboard: BusinessDashboard }>(
    "/api/organizations/current/business",
    { headers: { Authorization: `Bearer ${token}` } },
  );
