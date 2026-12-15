import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AgentsPage from "../src/pages/private/AgentsPage";
import { AuthProvider } from "../src/auth/AuthContext";
import { build, identity, session } from "./helpers/auth";
import * as ai from "../src/services/intelligenceService";
import * as insurance from "../src/services/insuranceService";
import * as claims from "../src/services/claimsService";
import * as finance from "../src/services/financeService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/claimsService");
jest.mock("../src/services/financeService");
jest.mock("../src/services/costService");

const target = { policyId: "policy-own", versionId: "version-own" };
const policy = {
  id: target.policyId,
  policyType: "medical" as const,
  policyNumberMasked: "***123",
  startDate: null,
  endDate: null,
  renewalDate: null,
  insurerName: "Aseguradora",
  status: "active",
  currentVersion: {
    id: target.versionId,
    versionNumber: 1,
    effectiveFrom: null,
    status: "active",
    document: {
      id: "doc",
      category: "policy",
      filename: "demo.pdf",
      sizeBytes: 10,
      sha256: "hash",
      createdAt: "2026-01-01",
    },
  },
  createdAt: "2026-01-01",
};

async function authenticatedBuild() {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-own", fullName: "Persona", role: "insured" } }),
  );
  built.api.getMe.mockResolvedValue({ user: { ...identity, role: "insured" } });
  await built.coordinator.restore();
  return built;
}

beforeEach(() => {
  jest.mocked(ai.getAiConsent).mockResolvedValue({
    available: true,
    granted: true,
    document: { version: "1", content: "texto" },
    decidedAt: null,
  });
  jest.mocked(ai.listInteractions).mockResolvedValue({ interactions: [] });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      ...policy,
      policyNumber: null,
      insurerOrganizationId: null,
      insuranceProductId: null,
      premiumAmount: null,
      currency: null,
      paymentFrequency: null,
      notes: null,
      versions: [policy.currentVersion],
    },
  });
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [] });
  jest.mocked(finance.listExpenses).mockResolvedValue({ expenses: [] });
});

it("presenta los ocho agentes y requiere sesión de asegurado", async () => {
  const built = await authenticatedBuild();
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter>
        <AgentsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  for (const name of [
    "PolicyReader",
    "CoverageAI",
    "ExclusionAI",
    "CostAdvisor",
    "ClaimAssistant",
    "DocumentCheck",
    "FinancialInsights",
    "SeguroChat",
  ])
    expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
  expect(screen.getAllByText(/Entrada:/)).toHaveLength(8);
  await waitFor(() =>
    expect(insurance.getPolicy).toHaveBeenCalledWith(
      target.policyId,
      expect.any(String),
    ),
  );
});

it("no muestra opciones de ejecución para terceros: usa solo pólizas, trámites y gastos propios", async () => {
  const built = await authenticatedBuild();
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter>
        <AgentsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  expect(
    await screen.findByRole("heading", { name: "Agentes IA" }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/tercero|otro titular/i)).not.toBeInTheDocument();
  expect(
    screen.getByText(/mismo cálculo que Estimar costos, sin IA/i),
  ).toBeInTheDocument();
});

it("envía una pregunta de cobertura y muestra abstención/cita y modo del resultado", async () => {
  const user = userEvent.setup();
  const built = await authenticatedBuild();
  jest.mocked(ai.askCoverage).mockResolvedValue({
    status: "insufficient_info",
    mode: "simulated",
    result: { points: [], notFound: [], needsConfirmation: [] },
    disclaimer: "Orientación informativa.",
  });
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter>
        <AgentsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  const card = await screen.findByRole("region", { name: "CoverageAI" });
  await user.type(
    within(card).getByLabelText("Pregunta sobre su póliza"),
    "¿Qué cubre mi póliza?",
  );
  await user.click(within(card).getByRole("button", { name: "Ejecutar" }));
  expect(
    await screen.findByText(/Información insuficiente; se abstuvo/),
  ).toBeInTheDocument();
  expect(screen.getByText(/Resultado simulado/)).toBeInTheDocument();
  expect(ai.askCoverage).toHaveBeenCalledWith(
    expect.any(String),
    target,
    "¿Qué cubre mi póliza?",
  );
});
