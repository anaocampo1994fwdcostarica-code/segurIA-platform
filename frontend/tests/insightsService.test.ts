// Contratos de /api de análisis por módulo: rutas exactas, codificación y tiempo límite.
import * as insights from "../src/services/insightsService";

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

it("las lecturas son GET y no usan el tiempo límite de IA", async () => {
  await insights.getPolicyInsights("t", "p 1", "v1");
  await insights.listCostEstimates("t", "p 1");
  await insights.getClaimInsights("t", "c/1");
  await insights.getDocumentInsights("t");
  await insights.getFinanceInsights("t", {
    currency: "USD",
    from: "2026-01-01",
  });
  expect(
    fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([
    "GET /api/policies/p%201/versions/v1/insights",
    "GET /api/policies/p%201/cost-estimates",
    "GET /api/claims/c%2F1/insights",
    "GET /api/documents/insights",
    "GET /api/finance/insights?currency=USD&from=2026-01-01",
  ]);
  expect(timeout.mock.calls.map(([ms]) => ms)).not.toContain(90_000);
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
    headers: { Authorization: "Bearer t" },
  });
});

it("las solicitudes explícitas son POST con el tiempo límite de IA", async () => {
  await insights.refreshPolicyInsights("t", "p1", "v1");
  await insights.estimateCost("t", "p1", {
    amount: "100.50",
    currency: "CRC",
    versionId: "v1",
  });
  await insights.refreshClaimInsights("t", "c1");
  await insights.requestFinanceInsights("t", { currency: "CRC" });
  expect(
    fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([
    "POST /api/policies/p1/versions/v1/insights/refresh",
    "POST /api/policies/p1/cost-estimate",
    "POST /api/claims/c1/insights/refresh",
    "POST /api/finance/insights",
  ]);
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual(Array(4).fill(90_000));
  expect(fetchMock.mock.calls[1]?.[1].body).toBe(
    JSON.stringify({ amount: "100.50", currency: "CRC", versionId: "v1" }),
  );
});
