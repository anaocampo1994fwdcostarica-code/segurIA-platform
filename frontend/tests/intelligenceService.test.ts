// Contratos HTTP de IA y Knowledge: rutas, métodos, Bearer, tiempos límite y 204.
import * as ai from "../src/services/intelligenceService";
import * as knowledge from "../src/services/knowledgeService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const fetchMock = jest.fn();
let timeout: jest.SpyInstance;

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => ({}),
  });
  globalThis.fetch = fetchMock;
  if (!AbortSignal.timeout)
    Object.assign(AbortSignal, {
      timeout: () => new AbortController().signal,
    });
  timeout = jest.spyOn(AbortSignal, "timeout");
});
afterEach(() => timeout.mockRestore());

const target = { policyId: "p 1", versionId: "v1" };
const BASE = "/api/ai/policies/p%201/versions/v1";

it("usa 90 s y envía Bearer en las llamadas que consumen IA", async () => {
  await ai.analyzePolicy("t", target, true);
  await ai.askQuestion("t", "exclusions", { ...target, question: "hola?" });
  await ai.adviseCost("t", {
    ...target,
    currency: "USD",
    amount: "1",
    deductible: "0",
  });
  await ai.checkDocuments("t", { ...target, procedureType: "reimbursement" });
  await ai.sendMessage("t", "c1", "hola");
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual(Array(5).fill(90_000));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    `${BASE}/analysis`,
    "/api/ai/exclusions",
    "/api/ai/cost-advisor",
    "/api/ai/document-check",
    "/api/ai/conversations/c1/messages",
  ]);
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
    method: "POST",
    body: JSON.stringify({ reprocess: true }),
    headers: { Authorization: "Bearer t" },
  });
});

it("llama las rutas de consulta, consentimiento y conversaciones", async () => {
  await ai.getAiConsent("t");
  await ai.setAiConsent("t", "revoked");
  await ai.getAgents("t");
  await ai.listInteractions("t");
  await ai.getAnalysis("t", target);
  await ai.confirmAnalysis("t", target);
  await ai.getPolicyPage("t", target, 3);
  await ai.listConversations("t");
  await ai.createConversation("t", target);
  await ai.getConversation("t", "c1");
  expect(
    fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([
    "GET /api/privacy/consents/ai_processing",
    "PUT /api/privacy/consents/ai_processing",
    "GET /api/ai/agents",
    "GET /api/ai/interactions",
    `GET ${BASE}/analysis`,
    `POST ${BASE}/analysis/confirm`,
    `GET ${BASE}/pages/3`,
    "GET /api/ai/conversations",
    "POST /api/ai/conversations",
    "GET /api/ai/conversations/c1",
  ]);
});

it("elimina una conversación aceptando 204 sin cuerpo", async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 204,
    headers: new Headers(),
  });
  await expect(ai.deleteConversation("t", "c1")).resolves.toBeUndefined();
  expect(fetchMock.mock.calls[0]?.[1].method).toBe("DELETE");
});

it("separa las rutas de Knowledge por alcance", async () => {
  await knowledge.listKnowledge("t");
  await knowledge.listKnowledge("t", "home");
  await knowledge.listManagedArticles("t", "platform");
  await knowledge.createArticle("t", "organization", {
    title: "abc",
    content: "x".repeat(20),
    articleType: "article",
    visibility: "organization_public",
    policyType: null,
    source: { name: "abc", publisher: "ab", referenceUrl: null },
  });
  await knowledge.publishArticle("t", "platform", "a1");
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/api/knowledge",
    "/api/knowledge?policyType=home",
    "/api/admin/knowledge",
    "/api/organizations/current/knowledge",
    "/api/admin/knowledge/a1/publish",
  ]);
});

it("consulta y elimina la memoria propia de los agentes", async () => {
  await ai.listMemories("t");
  fetchMock.mockResolvedValue({
    ok: true,
    status: 204,
    headers: new Headers(),
  });
  await ai.deleteMemory("t", "m 1");
  await ai.deleteAllMemories("t");
  expect(
    fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([
    "GET /api/ai/memory",
    "DELETE /api/ai/memory/m%201",
    "DELETE /api/ai/memory",
  ]);
});
