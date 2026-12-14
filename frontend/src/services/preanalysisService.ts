// Preanálisis de cobertura: el PDF de la póliza aplicado a una situación concreta (sin IA).
import { apiRequest, type HttpMethod } from "./api";
import type {
  Confirmation,
  Guidance,
  InsightView,
  PolicyFallbackData,
  ProfileData,
} from "../types/insights";

export type Stage = "before" | "after" | "authorization";
export interface Cited {
  page: number;
  quote: string;
  confirmation?: Confirmation;
}
export interface PreanalysisService {
  key: string;
  label: string;
  source: "benefit" | "authorization";
  page: number;
  optional: boolean;
}
export interface PreanalysisSetup {
  policyId: string;
  versionId: string;
  readable: boolean;
  demo: boolean;
  documentData: {
    insurer: { value: string } | null;
    product: { value: string } | null;
    policyNumber: { value: string } | null;
  } | null;
  analysis: { status: string; confirmed: boolean };
  services: PreanalysisService[];
}
export interface PreanalysisInput {
  versionId: string;
  serviceKey?: string;
  serviceText?: string;
  stage: Stage;
  serviceDate: string;
  situation?: string;
}
export interface DocumentItem extends Partial<Cited> {
  title: string;
  status: "possible_on_file" | "missing";
  onFile: Array<{ id: string; filename: string }>;
}
export interface PreanalysisResult {
  policyId: string;
  versionId: string;
  policy: {
    insurer: string | null;
    policyNumber: string | null;
    validity: string | null;
    demo: boolean;
  };
  situation: {
    service: string;
    stage: Stage;
    date: string;
    text: string | null;
  };
  coverage: {
    status: "listed" | "related" | "not_specific";
    statement: string;
    benefit: {
      key: string;
      name: string;
      page: number;
      limit: string | null;
      conditions: string[];
    } | null;
    related: Array<{ key: string; name: string; page: number }>;
    citations: Cited[];
  };
  restrictions: {
    exclusions: Array<Cited & { title: string }>;
    waitingPeriods: Array<Cited & { title: string }>;
    benefitConditions: Array<Cited & { title: string }>;
    note: string;
    exclusionsListed: number;
    exclusionsPage: number | null;
  };
  authorization: {
    status: "required" | "general" | "not_stated";
    statement: string;
    leadDays: number | null;
    reductionPercent: number | null;
    citations: Cited[];
    referral: {
      status: "stated" | "not_stated";
      statements: Array<Cited & { text: string }>;
    };
  };
  documents: {
    forReimbursement: DocumentItem[];
    forAuthorization: DocumentItem[];
    note: string;
  };
  payments: {
    network: boolean;
    inNetwork: { title: string; statement: string; citations: Cited[] };
    outOfNetwork: { title: string; statement: string; citations: Cited[] };
  };
  steps: Array<Partial<Cited> & { order: number; text: string }>;
  deadlines: Array<Cited & { label: string; text: string }>;
  abstentions: string[];
  disclaimer: string;
  savedInsights?: {
    coverage: InsightView<ProfileData> | null;
    exclusions: InsightView<ProfileData> | null;
  };
  fallback?: PolicyFallbackData | null;
  guidance?: Guidance | null;
}

function call<T>(
  token: string,
  path: string,
  method: HttpMethod = "GET",
  body?: unknown,
) {
  return apiRequest<T>(path, {
    method,
    body,
    headers: { Authorization: `Bearer ${token}` },
  });
}
const base = (policyId: string) =>
  `/api/policies/${encodeURIComponent(policyId)}`;

export const getPreanalysisSetup = (
  token: string,
  policyId: string,
  versionId: string,
) =>
  call<PreanalysisSetup>(
    token,
    `${base(policyId)}/preanalysis-setup?versionId=${encodeURIComponent(versionId)}`,
  );
export const runPreanalysis = (
  token: string,
  policyId: string,
  input: PreanalysisInput,
) =>
  call<PreanalysisResult>(
    token,
    `${base(policyId)}/preanalysis`,
    "POST",
    input,
  );
