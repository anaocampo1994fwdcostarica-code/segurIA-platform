// Estimar costos: parámetros leídos del PDF de la póliza y cálculo determinista (sin IA).
import { apiRequest, type HttpMethod } from "./api";

export type Modality = "in" | "out";
export type FactStatus =
  "identified" | "zero_explicit" | "not_applicable" | "not_found";

export interface CostService {
  key: string;
  name: string;
  page: number;
  optional: boolean;
  limit: { kind: "count" | "money" | "text"; text: string } | null;
}
export interface CostSetup {
  policyId: string;
  versionId: string;
  readable: boolean;
  demo: boolean;
  currency: "CRC" | "USD" | null;
  documentData: {
    insurer: { value: string } | null;
    product: { value: string } | null;
    policyNumber: { value: string } | null;
  } | null;
  validity: { from: string; to: string | null } | null;
  analysis: { status: string; confirmed: boolean };
  services: CostService[];
  networks: boolean;
}
export interface CostCondition {
  key: "coverage" | "coinsurance" | "tariff" | "deductible" | "copay";
  label: string;
  status: FactStatus;
  /** Porcentaje, o céntimos en tariff, deductible y copay. */
  value: number | null;
  text: string | null;
  page: number | null;
  quote: string | null;
  userEntered: boolean;
  contractual: number | null;
}
export interface CostMissing {
  key: string;
  title: string;
  why: string;
  state: "not_in_document";
  userCanEnter: { field: string; alternative?: string } | null;
}
export interface CostLine {
  key: "excess" | "deductible" | "coinsurance" | "copay" | "over_limit";
  amount: string;
}
export interface CostCalculation {
  currency: "CRC" | "USD";
  modality: Modality;
  amount: string;
  recognizedAmount: string;
  advance: string | null;
  insurerPays: string;
  patientPays: string;
  lines: CostLine[];
  share: number;
}
export interface CostResolution {
  ready: boolean;
  partial: boolean;
  conditions: CostCondition[];
  missing: CostMissing[];
  warnings: string[];
  calculation: CostCalculation | null;
  serviceName: string;
  currency: "CRC" | "USD" | null;
}
export interface CostRecord extends CostResolution {
  id: string;
  createdAt: string;
  status: "calculated" | "incomplete";
}
export interface CostInput {
  versionId: string;
  serviceKey: string;
  serviceDate: string;
  modality: Modality;
  recognizedTariff?: string;
  deductiblePending?: string;
  assumeBilledAsRecognized?: boolean;
}
export type CostCalculationInput = CostInput & { amount: string };
export interface CostHistory {
  calculated: Array<{
    id: string;
    createdAt: string;
    serviceName: string | null;
    serviceDate: string | null;
    modality: Modality | null;
    currency: "CRC" | "USD";
    amount: string;
    insurerPays: string;
    patientPays: string;
  }>;
  incomplete: Array<{
    id: string;
    createdAt: string;
    serviceName: string | null;
    missing: string[];
  }>;
}

export interface CostExplanationReply {
  status: "answered" | "blocked_by_validator";
  mode: "simulated" | "live";
  explanation: string[];
  citations: Array<{ quote: string; pageNumber: number; title: string }>;
  disclaimer: string;
}

function call<T>(
  token: string,
  path: string,
  method: HttpMethod = "GET",
  body?: unknown,
  timeoutMs?: number,
) {
  return apiRequest<T>(path, {
    method,
    body,
    timeoutMs,
    headers: { Authorization: `Bearer ${token}` },
  });
}
const base = (policyId: string) =>
  `/api/policies/${encodeURIComponent(policyId)}`;

export const getCostSetup = (
  token: string,
  policyId: string,
  versionId: string,
) =>
  call<CostSetup>(
    token,
    `${base(policyId)}/cost-setup?versionId=${encodeURIComponent(versionId)}`,
  );
export const getCostConditions = (
  token: string,
  policyId: string,
  input: CostInput,
) =>
  call<CostResolution>(
    token,
    `${base(policyId)}/cost-conditions`,
    "POST",
    input,
  );
export const calculateCost = (
  token: string,
  policyId: string,
  input: CostCalculationInput,
) =>
  call<CostRecord>(token, `${base(policyId)}/cost-calculations`, "POST", input);
export const getCostHistory = (token: string, policyId: string) =>
  call<CostHistory>(token, `${base(policyId)}/cost-calculations`);

/** Explicación opcional con IA de un cálculo propio; puede tardar lo que tarde el modelo. */
export const explainCost = (
  token: string,
  policyId: string,
  calculationId: string,
) =>
  call<CostExplanationReply>(
    token,
    `${base(policyId)}/cost-calculations/${encodeURIComponent(calculationId)}/explanation`,
    "POST",
    {},
    120_000,
  );
