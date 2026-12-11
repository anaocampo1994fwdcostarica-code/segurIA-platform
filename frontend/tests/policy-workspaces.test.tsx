import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "../src/auth/useAuth";
import { usePolicySelection } from "../src/hooks/usePolicySelection";
import PolicyBenefitsPage from "../src/pages/private/PolicyBenefitsPage";
import PreAnalysisPage from "../src/pages/private/PreAnalysisPage";
import * as insurance from "../src/services/insuranceService";
import type { PolicySelection } from "../src/hooks/usePolicySelection";

jest.mock("../src/hooks/usePolicySelection", () => ({
  usePolicySelection: jest.fn(),
}));
jest.mock("../src/auth/useAuth", () => ({ useAuth: jest.fn() }));
jest.mock("../src/services/insuranceService", () => ({
  resolvePolicyBenefits: jest.fn(),
  listBenefitUsages: jest.fn(),
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const selectionMock = jest.mocked(usePolicySelection);
const authMock = jest.mocked(useAuth);
const benefitsMock = jest.mocked(insurance.resolvePolicyBenefits);
const authorized = async <T,>(callback: (token: string) => Promise<T>) =>
  callback("synthetic-token");
const selection = {
  policies: [
    {
      id: "policy-synthetic",
      policyType: "medical",
      policyNumberMasked: "****-42",
      insurerName: "Aseguradora sintética",
      status: "pending",
    },
  ],
  versions: [
    {
      id: "version-synthetic",
      versionNumber: 1,
      effectiveFrom: "2026-01-01",
      status: "active",
      document: {
        id: "doc-synthetic",
        filename: "poliza.pdf",
        sizeBytes: 1,
        sha256: "hash",
      },
    },
  ],
  policyId: "policy-synthetic",
  versionId: "version-synthetic",
  error: null,
  reload: jest.fn(),
  selectPolicy: jest.fn(),
  selectVersion: jest.fn(),
} as unknown as PolicySelection;
const benefit = {
  id: "benefit-synthetic",
  benefitKey: "consulta_general",
  name: "Consulta general",
  selectionState: "contracted",
  plan: null,
  limitAmount: "50000.00",
  currency: "CRC",
  sourceContractDocumentId: "contract-synthetic",
  sourcePage: 2,
  sourceQuote: "Consulta general hasta CRC 50000",
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(insurance.listBenefitUsages).mockResolvedValue({ usages: [] });
  selectionMock.mockReturnValue(selection);
  authMock.mockReturnValue({ authorized } as ReturnType<typeof useAuth>);
});

test("consulta automáticamente evidencia persistida y abre condiciones", async () => {
  benefitsMock.mockResolvedValue({
    sources: { status: "resolved_sources", conflicts: [], uncertain: [] },
    benefits: [
      {
        benefitKey: "consulta_general",
        status: "contracted_documented",
        contracted: benefit,
        offered: [],
      },
    ],
  });
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Consulta general")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Consultar beneficios" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Ver condiciones/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Consulta general hasta CRC 50000",
  );
  await screen.findByText(/Consumo no confirmado/);
  expect(benefitsMock).toHaveBeenCalledWith(
    "policy-synthetic",
    expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    "synthetic-token",
  );
});

test("no presenta como contratado un beneficio ofrecido", async () => {
  benefitsMock.mockResolvedValue({
    sources: { status: "resolved_sources", conflicts: [], uncertain: [] },
    benefits: [
      {
        benefitKey: "consulta_general",
        status: "contract_not_established",
        contracted: null,
        offered: [benefit],
      },
    ],
  });
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByText(/Todavía no tenemos beneficios contratados/),
  ).toBeInTheDocument();
  expect(screen.queryByText("Consulta general")).not.toBeInTheDocument();
});

test("muestra error de resolución sin datos simulados", async () => {
  benefitsMock.mockRejectedValue(new Error("sin conexión"));
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos consultar los beneficios.",
  );
  expect(screen.queryByText("Consulta general")).not.toBeInTheDocument();
});

test("preanálisis enlaza a la versión seleccionada sin ejecutar un agente al abrir", async () => {
  render(
    <MemoryRouter>
      <PreAnalysisPage />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(
      screen.getByRole("link", { name: "Abrir preanálisis de esta póliza" }),
    ).toHaveAttribute(
      "href",
      "/asegurado/polizas/policy-synthetic/analisis?versionId=version-synthetic",
    ),
  );
});
