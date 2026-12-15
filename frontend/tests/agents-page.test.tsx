import { render, screen, within } from "@testing-library/react";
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
  jest.clearAllMocks();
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

async function renderCatalog() {
  const built = await authenticatedBuild();
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter>
        <AgentsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  await screen.findByText("Aún no hay ejecuciones registradas.");
}

const NAMES = [
  "PolicyReader",
  "CoverageAI",
  "ExclusionAI",
  "DocumentCheck",
  "FinancialInsights",
  "CostAdvisor",
  "ClaimAssistant",
  "SeguroChat",
];

it("orienta sobre los ocho agentes en los tres grupos, con enlace a cada uno", async () => {
  await renderCatalog();
  for (const name of ["Motores internos", "Híbridos guiados", "Conversacional"])
    expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
  expect(
    screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(NAMES);
  for (const text of [/Entrada:/, /Salida:/, /Cuándo actúa:/])
    expect(screen.getAllByText(text)).toHaveLength(8);
  expect(
    screen.getByRole("link", { name: "Abrir CoverageAI" }),
  ).toHaveAttribute("href", "/asegurado/agentes/coverage_ai");
  expect(
    screen.getByRole("link", { name: "Abrir SeguroChat" }),
  ).toHaveAttribute("href", "/asegurado/copilot");
  const card = within(screen.getByRole("region", { name: "CostAdvisor" }));
  expect(
    card.getByRole("link", { name: "Ir a Estimar costos" }),
  ).toHaveAttribute("href", "/asegurado/estimar-costos");
  expect(
    within(screen.getByRole("region", { name: "SeguroChat" })).getAllByRole(
      "link",
    ),
  ).toHaveLength(1);
});

it("no tiene formularios ni consentimiento y solo lee las ejecuciones", async () => {
  await renderCatalog();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.queryByRole("main")).toBeNull();
  expect(screen.queryByText(/tercero|otro titular/i)).not.toBeInTheDocument();
  expect(ai.listInteractions).toHaveBeenCalledTimes(1);
  for (const call of [
    ai.getAiConsent,
    ai.analyzePolicy,
    ai.askCoverage,
    ai.askExclusions,
    ai.createConversation,
    ai.sendMessage,
    insurance.listPolicies,
    claims.listClaims,
    finance.listExpenses,
  ])
    expect(call).not.toHaveBeenCalled();
});
