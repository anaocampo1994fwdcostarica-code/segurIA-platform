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
/** "calculation": el resultado lo calcula el código; el modelo solo lo explica. */
export type AgentKind = "model" | "calculation";
export interface Agent {
  id: string;
  name: string;
  available: boolean;
  kind: AgentKind;
}
export interface AgentCatalogReply {
  budgetAvailable?: boolean;
  mode: AiMode;
  provider: "deepseek" | "simulator" | null;
  model: string | null;
  agents: Agent[];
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
}
export interface Analysis {
  status:
    "not_started" | "processing" | "needs_review" | "succeeded" | "failed";
  attempts: number;
  errorCode: string | null;
  confirmed: boolean;
  policyVersion: { id: string; versionNumber: number };
  mode: "simulated" | "live" | null;
  summary: Array<{ statement: string; pages: number[] }>;
  clauses: Clause[];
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
export interface CitedStatement {
  statement: string;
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
export interface CostInput extends Target {
  currency: "CRC" | "USD";
  amount: string;
  deductible: string;
  copayPercent?: number;
  copayFixed?: string;
  limit?: string | null;
}
export interface CostReply {
  activity?: Activity[];
  stopReason?: StopReason;
  calculation: CostCalculation;
  status: ReplyStatus;
  mode: ReplyMode;
  explanation: string[];
  citations: Citation[];
  disclaimer: string;
  errorCode?: string;
  notice?: string;
}

export interface DocumentCheckInput extends Target {
  procedureType: "reimbursement" | "indemnity";
  items?: Array<{ requirementClauseId: string; documentId: string | null }>;
}
export interface Requirement {
  requirementClauseId: string;
  title: string;
  pageNumber: number;
  quote: string;
}
export interface DocumentCheckReply {
  activity?: Activity[];
  stopReason?: StopReason;
  status: ReplyStatus;
  mode: ReplyMode;
  provided: Array<
    Requirement & {
      document: { id: string; category: string; createdAt: string };
    }
  >;
  missing: Requirement[];
  notes: CitedStatement[];
  disclaimer: string;
  errorCode?: string;
  notice?: string;
}

export type ChatRoute =
  | "coverage_ai"
  | "exclusion_ai"
  | "cost_advisor"
  | "document_check"
  | "claim_assistant"
  | "general";
export interface Conversation extends Target {
  id: string;
  createdAt: string;
  updatedAt: string;
}
export interface ChatReply extends Answer {
  route: ChatRoute;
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

export const getAiConsent = (token: string) => call<AiConsent>(token, CONSENT);
export const setAiConsent = (token: string, decision: "granted" | "revoked") =>
  call<AiConsent>(token, CONSENT, "PUT", { decision });

export const getAgents = (token: string) =>
  call<AgentCatalogReply>(token, "/api/ai/agents");
export const listInteractions = (token: string) =>
  call<{ interactions: Interaction[] }>(token, "/api/ai/interactions");

export const getAnalysis = (token: string, target: Target) =>
  call<Analysis>(token, `${versionPath(target)}/analysis`);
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
export const confirmAnalysis = (token: string, target: Target) =>
  call<Analysis>(token, `${versionPath(target)}/analysis/confirm`, "POST", {});
export const getPolicyPage = (
  token: string,
  target: Target,
  pageNumber: number,
) => call<PolicyPage>(token, `${versionPath(target)}/pages/${pageNumber}`);

export const askQuestion = (
  token: string,
  kind: "coverage" | "exclusions",
  input: Target & { question: string },
) => call<Answer>(token, `/api/ai/${kind}`, "POST", input, AI_TIMEOUT_MS);
export const adviseCost = (token: string, input: CostInput) =>
  call<CostReply>(token, "/api/ai/cost-advisor", "POST", input, AI_TIMEOUT_MS);
export const checkDocuments = (token: string, input: DocumentCheckInput) =>
  call<DocumentCheckReply>(
    token,
    "/api/ai/document-check",
    "POST",
    input,
    AI_TIMEOUT_MS,
  );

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
