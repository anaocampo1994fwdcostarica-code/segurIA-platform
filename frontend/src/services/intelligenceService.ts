// M03/M04/M05: contratos de /api/ai y del consentimiento de procesamiento con IA.
// Las llamadas que pueden consumir el modelo usan un tiempo límite amplio; quien las invoca
// debe usar `authorized(..., { safeToRepeat: false })` para que nunca se repitan solas.
import { apiRequest, type HttpMethod } from "./api";

export const AI_TIMEOUT_MS = 90_000;

export type AiMode = "disabled" | "simulated" | "live";
/** Modo de una respuesta concreta; "none" = no se llamó a ningún modelo. */
export type ReplyMode = "simulated" | "live" | "none";
export type ReplyStatus =
  "answered" | "insufficient_info" | "blocked_by_validator" | "provider_error";

export interface AiConsent {
  available: boolean;
  granted: boolean;
  document: { version: string; content: string } | null;
  decidedAt: string | null;
}
export interface Interaction {
  id: string;
  agent: string;
  status: ReplyStatus;
  mode: ReplyMode;
  model: string | null;
  promptVersion: string;
  createdAt: string;
}

export type ClauseType =
  | "coverage"
  | "exclusion"
  | "deductible"
  | "copay"
  | "limit"
  | "requirement"
  | "waiting_period";
export interface Clause {
  id: string;
  clauseType: ClauseType;
  title: string;
  sectionRef: string | null;
  pageNumber: number;
  quote: string;
  amount: number | null;
  currency: string | null;
  confirmed: boolean;
  /** Comprobación automática de la cita contra el texto de la página; no implica cobertura. */
  quoteVerified: boolean;
  /** Columnas de la tabla del PDF; null con modelo real o si el texto no venía en tabla. */
  row: ClauseRow | null;
}
export interface ClauseRow {
  name: string;
  values: Array<{ label: string | null; value: string }>;
}
/** Dato leído de la portada de la póliza, con su página. */
export type DocumentFact = { value: string; pageNumber: number } | null;
export interface DocumentData {
  insurer: DocumentFact;
  product: DocumentFact;
  /** Llega ya enmascarado. */
  policyNumber: DocumentFact;
  validity: DocumentFact;
  premium?: DocumentFact;
}
export type SummaryTopic = "covers" | "you_pay" | "available" | "how_to_use";
export interface SummaryItem {
  /** Ausente en análisis antiguos. */
  topic?: SummaryTopic;
  statement: string;
  pages: number[];
  sources?: Array<{ pageNumber: number; quote: string }>;
}
export interface Analysis {
  status:
    "not_started" | "processing" | "needs_review" | "succeeded" | "failed";
  /** Control interno de costo: no se muestra al asegurado. */
  attempts: number;
  /** Máximo de intentos de análisis automático para este documento. */
  attemptsLimit: number;
  /** El documento ya no admite más análisis. */
  attemptsExhausted: boolean;
  /** `null` si el servidor no pudo leer el PDF. */
  documentData?: DocumentData | null;
  errorCode: string | null;
  confirmed: boolean;
  policyVersion: { id: string; versionNumber: number };
  /** Origen del resultado guardado: simulador o modelo real; null si no hay registro. */
  mode: "simulated" | "live" | "none" | null;
  /** VersiÃ³n del lector registrada; permite detectar resultados extraÃ­dos por lectores anteriores. */
  readerVersion: string | null;
  readerStale: boolean;
  /** Modelo que produjo el resultado; solo con mode "live" y si el servidor lo registró. */
  model: string | null;
  /** Cuándo se produjo el resultado guardado (ISO). */
  analyzedAt: string | null;
  summary: SummaryItem[];
  clauses: Clause[];
  processing: {
    totalPages: number;
    pagesProcessed: number;
    pagesWithoutText: number;
    pagesPending: number;
    pendingPageNumbers: number[];
    segmentsProcessed: number;
    totalSegments: number;
    coverageStatus: "complete" | "partial";
    coverageReason: string | null;
  } | null;
}
/** Límite de un beneficio tal como lo dice el documento: usos, dinero o texto. */
export interface BenefitLimit {
  kind: "count" | "money" | "text";
  text: string;
  quantity?: number;
  unit?: string;
  period?: string;
}
export interface BenefitCoverage {
  /** "policy_coinsurance" y "benefit_coinsurance" se derivan del coaseguro; no son un % propio. */
  kind:
    | "explicit"
    | "benefit_coinsurance"
    | "policy_coinsurance"
    | "no_coinsurance"
    | "no_cost";
  percent: number | null;
  outOfNetworkPercent?: number | null;
  page?: number;
  label: string | null;
}
export interface BenefitOverviewItem {
  confirmation?: "confirmed" | "pending";
  key: string;
  name: string;
  page: number;
  section: "table" | "additional";
  optional: boolean;
  limit: BenefitLimit | null;
  conditions: string[];
  coverage: BenefitCoverage | null;
  quote: string;
  quoteVerified: boolean;
  usage: {
    benefitId: string | null;
    registeredCount: number;
    used: number | null;
    available: number | null;
  };
}
/** Beneficios leídos del PDF vigente (sin modelo, sin confirmar el análisis). */
export interface BenefitOverview {
  documentData: DocumentData | null;
  policyCoinsurance: {
    confirmation?: "confirmed" | "pending";
    page: number;
    quote: string;
    inNetwork: number;
    outOfNetwork: number;
  } | null;
  benefits: BenefitOverviewItem[];
}
export interface PolicyPage {
  pageNumber: number;
  pageCount: number;
  text: string;
}

export interface Citation {
  ref: string;
  type: "clause" | "knowledge";
  id: string;
  quote: string;
  title: string;
  pageNumber: number | null;
  sectionRef: string | null;
  sourceUrl: string | null;
  verifiedAt: string | null;
}
/** Respaldo de un punto en las respuestas deterministas; ausente en modelo e historial antiguo. */
export type PointBasis =
  | "contract_confirmed"
  | "contract_pending"
  | "institutional"
  | "personal"
  | "estimate";
export interface CitedStatement {
  statement: string;
  basis?: PointBasis;
  citations: Citation[];
}
export interface GroundedResult {
  points: CitedStatement[];
  notFound: string[];
  needsConfirmation: string[];
}
/** Acción verificable ejecutada por un agente; nunca razonamiento del modelo. */
export interface Activity {
  tool: string;
  label: string;
  agent: string;
}
/** Cómo terminó la ejecución. Ausente sin llamada al modelo o en historial antiguo. */
export type StopReason =
  | "final"
  | "clarification"
  | "abstention"
  | "step_limit"
  | "tool_limit"
  | "time_limit"
  | "token_limit"
  | "repetition_limit"
  | "invalid_decisions";
/** Valores con los que se ejecutó la herramienta de cálculo. */
export interface CostScenario {
  currency: "CRC" | "USD";
  amount: string;
  deductible: string;
  copayPercent: number;
  copayFixed: string;
  limit: string | null;
}
/** Estimación determinista: la calcula el código, no el modelo. */
export interface CostCalculation {
  currency: string;
  amount: string;
  deductibleApplied: string;
  copayApplied: string;
  excessOverLimit: string;
  estimatedInsurer: string;
  estimatedOutOfPocket: string;
}
export interface Answer {
  /** Ausente en mensajes antiguos del historial. */
  activity?: Activity[];
  stopReason?: StopReason;
  /** Pregunta del agente al titular para poder responder. */
  clarification?: string;
  calculation?: CostCalculation;
  scenario?: CostScenario;
  status: ReplyStatus;
  mode: ReplyMode;
  result: GroundedResult;
  disclaimer: string;
}

export interface Target {
  policyId: string;
  versionId: string;
}
export type ChatRoute =
  | "coverage_ai"
  | "exclusion_ai"
  | "cost_advisor"
  | "document_check"
  | "claim_assistant"
  | "financial_insights"
  | "general";
export interface Conversation extends Target {
  id: string;
  createdAt: string;
  updatedAt: string;
}
/** Respuesta resuelta localmente, sin modelo ni cuota (saludos, temas ajenos, datos de terceros). */
export type LocalReplyKind =
  | "social"
  | "out_of_scope"
  | "private_refusal"
  | "assistance";
export interface ChatReply extends Answer {
  route: ChatRoute;
  /** Presente solo en respuestas locales (sin trazas ni aviso). */
  kind?: LocalReplyKind;
  /** Respuesta directa: se muestra antes que los puntos. */
  text?: string;
  private?: boolean;
  /** Pantalla de SegurIA relacionada con la respuesta. */
  module?: { label: string; path: string };
  /** Respuestas de emergencia (kind «assistance»): número a destacar y enlaces relacionados. */
  emergency?: { number: string; urgent: boolean };
  links?: { label: string; path: string }[];
}
export type ChatMessage =
  | { id: string; role: "user"; createdAt: string; text: string }
  | ({ id: string; role: "assistant"; createdAt: string } & ChatReply);

/** Recuerdo que un agente guarda sobre el titular (contexto, no es evidencia). */
export interface AgentMemory {
  id: string;
  agent: string;
  type: string;
  policyId: string | null;
  policyVersionId: string | null;
  claimTrackingId: string | null;
  createdAt: string;
  expiresAt: string;
  valid: boolean;
  content: { topics?: string[]; statements?: string[]; data?: object };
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
const id = encodeURIComponent;
const versionPath = ({ policyId, versionId }: Target) =>
  `/api/ai/policies/${id(policyId)}/versions/${id(versionId)}`;
const CONSENT = "/api/privacy/consents/ai_processing";

export interface PolicyExplanationReply {
  status: "answered" | "blocked_by_validator";
  mode: "simulated" | "live";
  points: Array<{
    topic: "covers" | "you_pay" | "available" | "how_to_use" | null;
    statement: string;
    pages: number[];
  }>;
  disclaimer: string;
}

/** Explicación opcional con IA de la lectura ya hecha; no cambia cláusulas. */
export const explainPolicy = (token: string, target: Target) =>
  call<PolicyExplanationReply>(
    token,
    `${versionPath(target)}/analysis/explanation`,
    "POST",
    {},
    120_000,
  );

export const getAiConsent = (token: string) => call<AiConsent>(token, CONSENT);
export const setAiConsent = (token: string, decision: "granted" | "revoked") =>
  call<AiConsent>(token, CONSENT, "PUT", { decision });

export const listInteractions = (token: string) =>
  call<{ interactions: Interaction[] }>(token, "/api/ai/interactions");

export const getAnalysis = (token: string, target: Target) =>
  call<Analysis>(token, `${versionPath(target)}/analysis`);
export const getBenefitOverview = (token: string, target: Target) =>
  call<BenefitOverview>(token, `${versionPath(target)}/benefits`);
export const analyzePolicy = (
  token: string,
  target: Target,
  reprocess: boolean,
) =>
  call<Analysis>(
    token,
    `${versionPath(target)}/analysis`,
    "POST",
    { reprocess },
    AI_TIMEOUT_MS,
  );
export const refreshPolicyAnalysis = (token: string, target: Target) =>
  call<Analysis>(token, `${versionPath(target)}/analysis/refresh`, "POST", {});
export const askCoverage = (token: string, target: Target, question: string) =>
  call<Answer>(
    token,
    `${versionPath(target)}/coverage`,
    "POST",
    { question },
    AI_TIMEOUT_MS,
  );
export const askExclusions = (
  token: string,
  target: Target,
  question: string,
) =>
  call<Answer>(
    token,
    `${versionPath(target)}/exclusions`,
    "POST",
    { question },
    AI_TIMEOUT_MS,
  );
/** `clauseId`: una cláusula que se tenía a la vista; si ya no está, el servidor responde 409. */
export const confirmAnalysis = (
  token: string,
  target: Target,
  clauseId?: string,
) =>
  call<Analysis>(token, `${versionPath(target)}/analysis/confirm`, "POST", {
    clauseId,
  });
export const getPolicyPage = (
  token: string,
  target: Target,
  pageNumber: number,
) => call<PolicyPage>(token, `${versionPath(target)}/pages/${pageNumber}`);

export const listConversations = (token: string) =>
  call<{ conversations: Conversation[] }>(token, "/api/ai/conversations");
export const createConversation = (token: string, target: Target) =>
  call<{ conversation: Conversation }>(
    token,
    "/api/ai/conversations",
    "POST",
    target,
  );
export const getConversation = (token: string, conversationId: string) =>
  call<{ conversation: Conversation & { messages: ChatMessage[] } }>(
    token,
    `/api/ai/conversations/${id(conversationId)}`,
  );
export const sendMessage = (
  token: string,
  conversationId: string,
  message: string,
) =>
  call<{ reply: ChatReply }>(
    token,
    `/api/ai/conversations/${id(conversationId)}/messages`,
    "POST",
    { message },
    AI_TIMEOUT_MS,
  );
export const deleteConversation = (token: string, conversationId: string) =>
  call<void>(token, `/api/ai/conversations/${id(conversationId)}`, "DELETE");

export const listMemories = (token: string) =>
  call<{ memories: AgentMemory[] }>(token, "/api/ai/memory");
export const deleteMemory = (token: string, memoryId: string) =>
  call<void>(token, `/api/ai/memory/${id(memoryId)}`, "DELETE");
export const deleteAllMemories = (token: string) =>
  call<void>(token, "/api/ai/memory", "DELETE");
