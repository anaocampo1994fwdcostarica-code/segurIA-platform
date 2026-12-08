import { apiRequest } from "./api";
import type { ClaimFilters } from "./claimsService";
import {
  AI_TIMEOUT_MS,
  type ReplyMode,
  type ReplyStatus,
  type Activity,
  type StopReason,
} from "./intelligenceService";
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
}
export interface FinancialInsights {
  activity?: Activity[];
  stopReason?: StopReason;
  status: ReplyStatus;
  mode: ReplyMode;
  metrics: FinanceSummary;
  summary: string;
  observations: Array<{ statement: string; source: "currencies" | "monthly" }>;
  disclaimer: string;
  errorCode?: string;
  notice?: string;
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
export const getFinancialInsights = (
  token: string,
  filters: ClaimFilters & { expenseType?: string } = {},
) =>
  apiRequest<FinancialInsights>(`/api/ai/financial-insights${query(filters)}`, {
    headers: auth(token),
    timeoutMs: AI_TIMEOUT_MS,
  });
