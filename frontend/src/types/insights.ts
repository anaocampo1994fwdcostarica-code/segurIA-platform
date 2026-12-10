// Contrato común de resultados de análisis (docs/arquitectura/28 §7). El cliente usa `kind`
// (clave funcional estable) y nunca ve nombres técnicos de agentes.
import type {
  Citation,
  CitedStatement,
  CostCalculation,
} from "../services/intelligenceService";

export type InsightStatus =
  | "ready"
  | "queued"
  | "not_started"
  | "waiting_user"
  | "unavailable"
  | "failed";

export type InsightReason =
  | "CONSENT_REQUIRED"
  | "NOT_CONFIRMED"
  | "QUOTA"
  | "BUDGET"
  | "AI_DISABLED"
  | "AWAITING_AUTHORIZATION"
  | "NO_SOURCES"
  | "NO_DATA"
  | "NO_REQUIREMENTS"
  | "TERMINAL_STATE"
  | "PROVIDER_ERROR"
  | "ATTEMPTS_EXCEEDED";

export type InsightKind =
  | "coverage"
  | "exclusions"
  | "document_check"
  | "claim_guidance"
  | "financial"
  | "cost";

export interface InsightView<T = unknown> {
  kind: InsightKind;
  status: InsightStatus;
  reason: InsightReason | null;
  stale: boolean;
  generatedAt: string | null;
  mode: "live" | "simulated" | "none" | null;
  canRequest: boolean;
  data: T | null;
}

export type Point = CitedStatement;

export interface ProfileData {
  points: Point[];
  notFound: string[];
  needsConfirmation: string[];
  disclaimer: string;
}

export interface DocumentCheckData {
  items: Array<{
    requirementId: string;
    label: string;
    status: "present" | "missing" | "unknown";
    note?: string;
    citations: Citation[];
  }>;
  missingCount: number;
  disclaimer: string;
}

export interface GuidanceData {
  points: Point[];
  nextSteps: Array<{ text: string; referenceDate: string | null }>;
  needsConfirmation: string[];
  disclaimer: string;
}

export interface FinancialData {
  summary?: string | null;
  observations?: Array<{
    statement: string;
    source: "currencies" | "monthly";
  }>;
  filters?: Record<string, string | null>;
  disclaimer: string;
}

export interface CostData {
  /** null cuando la póliza no trae deducible, copago o tope suficientes para calcular. */
  calculation: CostCalculation | null;
  missingParameters?: string[];
  scenario?: unknown;
  explanation: Point[] | null;
  disclaimer: string;
}

export interface FinanceInsightFilters {
  from?: string;
  to?: string;
  currency?: "CRC" | "USD";
  policyId?: string;
}

export interface CostEstimateInput {
  amount: string;
  currency: "CRC" | "USD";
  scenario?: string;
  versionId?: string;
}

export interface CostEstimateHistoryItem {
  id: string;
  createdAt: string;
  amount: string | null;
  currency: string | null;
  mode: "live" | "simulated" | "none";
  calculation: CostCalculation | null;
}

export interface DocumentInsightItem {
  documentId: string;
  context: {
    type: "policy" | "claim";
    policyId?: string;
    versionId?: string;
    claimId?: string;
  };
  status: InsightStatus;
  reviewedAt: string | null;
  /** Cómo se produjo la revisión; `null` si todavía no hay resultado. */
  mode: "live" | "simulated" | "none" | null;
}
