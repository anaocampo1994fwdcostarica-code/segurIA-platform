import * as claims from "../src/services/claimsService";
import * as finance from "../src/services/financeService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => ({}),
  });
  globalThis.fetch = fetchMock;
});

it("usa rutas autenticadas y codifica filtros e identificadores de reembolsos", async () => {
  await claims.listClaims("token", {
    status: "information_required",
    q: "factura médica",
  });
  await claims.createClaim({
    policyId: "p-1",
    claimType: "reimbursement",
    title: "Reembolso sintético",
    eventDate: "2026-12-01",
    amountRequested: "12.34",
    currency: "CRC",
  })("token");
  await claims.recordReceipt("claim/1", {
    amount: "12.34",
    receivedOn: "2026-12-02",
  })("token");

  expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual(
    [
      ["/api/claims?status=information_required&q=factura+m%C3%A9dica", "GET"],
      ["/api/claims", "POST"],
      ["/api/claims/claim%2F1/receipts", "POST"],
    ],
  );
  expect(
    fetchMock.mock.calls.every(
      ([, init]) => init.headers.Authorization === "Bearer token",
    ),
  ).toBe(true);
  expect(fetchMock.mock.calls[1][1].body).toContain(
    '"amountRequested":"12.34"',
  );
});

it("separa filtros CRC y USD y registra consultas financieras autenticadas", async () => {
  await finance.getFinanceSummary("token", {
    currency: "USD",
    from: "2026-01-01",
    to: "2026-12-31",
  });
  await finance.createExpense({
    policyId: null,
    claimTrackingId: null,
    expenseType: "copay",
    description: "Copago sintético",
    amount: "10.20",
    currency: "USD",
    incurredOn: "2026-12-01",
  })("token");
  await finance.getFinancialInsights("token", { currency: "USD" });

  expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual(
    [
      [
        "/api/finance/summary?currency=USD&from=2026-01-01&to=2026-12-31",
        "GET",
      ],
      ["/api/finance/expenses", "POST"],
      ["/api/ai/financial-insights?currency=USD", "GET"],
    ],
  );
  expect(fetchMock.mock.calls[1][1].body).toContain('"amount":"10.20"');
});

it("usa el tiempo límite de IA en asistente, documentos y finanzas", async () => {
  if (!AbortSignal.timeout)
    Object.assign(AbortSignal, {
      timeout: () => new AbortController().signal,
    });
  const timeout = jest.spyOn(AbortSignal, "timeout");
  await claims.askClaimAssistant("claim/1", "¿Qué sigue?")("token");
  await claims.checkClaimDocuments("claim/1", [])("token");
  await finance.getFinancialInsights("token");
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual(Array(3).fill(90_000));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/api/ai/claims/claim%2F1/assistant",
    "/api/ai/claims/claim%2F1/document-check",
    "/api/ai/financial-insights",
  ]);
  timeout.mockRestore();
});
