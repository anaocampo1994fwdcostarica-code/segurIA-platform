import { apiRequest } from "./api";
import type { ClaimFilters } from "./claimsService";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const query = (filters: object) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(
    ([key, value]) =>
      typeof value === "string" && value && params.set(key, value),
  );
  const search = params.toString();
  return search ? `?${search}` : "";
};
export interface Expense {
  id: string;
  policyId: string | null;
  claimTrackingId: string | null;
  expenseType: "premium" | "deductible" | "copay" | "out_of_pocket" | "other";
  description: string;
  amount: string;
  currency: "CRC" | "USD";
  incurredOn: string;
  createdAt: string;
}
export interface FinanceSummary {
  from: string | null;
  to: string | null;
  policyId: string | null;
  currencies: Array<{
    currency: "CRC" | "USD";
    expenses: string;
    premiums: string;
    deductible: string;
    copay: string;
    outOfPocket: string;
    other: string;
    reimbursementsReceived: string;
    totalOutflow: string;
  }>;
  monthly: Array<{
    month: string;
    currency: "CRC" | "USD";
    expenses: string;
    reimbursementsReceived: string;
    categories: Record<string, string>;
  }>;
  methodology: string;
  /**
   * Saldo por moneda, solo de trámites presentados; los demás van en `notPresented`.
   * Ausente con un backend sin actualizar.
   */
  balances?: Array<{
    currency: "CRC" | "USD";
    requested: string;
    received: string;
    unrecognized: string;
    pendingBalance: string;
    notPresented?: string;
  }>;
  /** Gasto de «Mis reembolsos» por mes de atención. Ausente con un backend sin actualizar. */
  claimSpendMonthly?: Array<{
    month: string;
    currency: "CRC" | "USD";
    count: number;
    providerPaid: string;
    requestedOnly: string;
    withoutProviderAmount: number;
    outOfPocket: string | null;
  }>;
  /** Totales de «Mis reembolsos» por moneda. Los campos opcionales pueden faltar. */
  claimSpend?: Array<{
    currency: "CRC" | "USD";
    providerPaid?: string;
    requestedOnly?: string;
    medicalSpend?: string;
    received?: string;
    approvedPending?: string;
    approvedTotal?: string;
    approvedWithoutAmount?: number;
    withoutProviderAmount?: number;
  }>;
}
export const listExpenses = (token: string, filters: ClaimFilters = {}) =>
  apiRequest<{ expenses: Expense[] }>(
    `/api/finance/expenses${query(filters)}`,
    { headers: auth(token) },
  );
export const createExpense =
  (input: Omit<Expense, "id" | "createdAt">) => (token: string) =>
    apiRequest<{ expense: Expense }>("/api/finance/expenses", {
      method: "POST",
      body: input,
      headers: auth(token),
    });
export const getFinanceSummary = (token: string, filters: ClaimFilters = {}) =>
  apiRequest<{ summary: FinanceSummary }>(
    `/api/finance/summary${query(filters)}`,
    { headers: auth(token) },
  );
