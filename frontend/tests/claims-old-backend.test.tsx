// Reproduce el reporte: con el 3001 anterior, /api/claims/summary responde 404 y los reembolsos
// llegan sin `finance`; la pantalla se quedaba en blanco (reading 'approvedPending').
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as claims from "../src/services/claimsService";
import {
  canRegisterPayment,
  paymentDisabledReason,
} from "../src/components/claims/claimRules";
import ClaimsPage from "../src/pages/private/ClaimsPage";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
const mockAuthorized = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => ({ authorized: mockAuthorized, user: { role: "insured" } }),
}));
jest.mock("../src/auth/sessionCoordinator", () => ({
  StaleSessionError: class StaleSessionError extends Error {},
}));
jest.mock("../src/services/insuranceService");

const oldClaim = {
  id: "c1",
  policyId: "p1",
  policyType: "medical",
  claimType: "reimbursement",
  title: "Consulta de psicología",
  description: null,
  status: "approved",
  eventDate: "2026-12-01",
  amountRequested: "45000.00",
  amountApproved: "36000.00",
  amountReceived: "20000.00",
  currency: "CRC",
  externalReference: "RE-1",
  requirements: [],
  documents: [],
  receipts: [],
  history: [],
};
const fetchMock = jest.fn();
const respond = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
  });

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  mockAuthorized.mockImplementation((action: (token: string) => unknown) =>
    action("t"),
  );
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("servidor desactualizado", () => {
  test("las reglas no fallan si faltan los montos calculados", () => {
    const bare = { ...oldClaim } as unknown as claims.ClaimTracking;
    expect(() => canRegisterPayment(bare)).not.toThrow();
    expect(canRegisterPayment(bare)).toBe(false);
    expect(paymentDisabledReason(bare)).toEqual(expect.any(String));
  });

  test("el servicio completa `finance` y el resumen cuando el servidor no los envía", async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes("/summary")
        ? respond(404, {})
        : respond(200, { claim: oldClaim }),
    );
    const { claim } = await claims.getClaim("t", "c1");
    expect(claim.finance).toMatchObject({
      approvedPending: "16000.00",
      unrecovered: "25000.00",
    });
    await expect(claims.getClaimsSummary("t")).rejects.toBeDefined();
    fetchMock.mockImplementation(() => respond(200, {}));
    expect((await claims.getClaimsSummary("t")).summary).toEqual({
      totalCount: 0,
      paidCount: 0,
      openCount: 0,
      byCurrency: [],
    });
  });

  test("la página no queda en blanco: muestra un mensaje claro con 404 y datos incompletos", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/api/claims/summary"))
        return respond(404, { error: "NOT_FOUND" });
      if (url.includes("/api/claims/c1"))
        return respond(200, { claim: oldClaim });
      if (url.includes("/api/claims"))
        return respond(200, { claims: [oldClaim] });
      return respond(200, {});
    });
    render(
      <MemoryRouter initialEntries={["/asegurado/reembolsos?reembolso=c1"]}>
        <Routes>
          <Route path="/asegurado/reembolsos" element={<ClaimsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "Mis reembolsos" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Si el servidor se acaba de actualizar/),
    ).toBeInTheDocument();
    expect(
      await screen.findAllByText(/Consulta de psicología/),
    ).not.toHaveLength(0);
  });
});
