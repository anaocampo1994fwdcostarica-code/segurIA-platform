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
jest.mock("../src/auth/useAuth", () => ({
  useAuth: jest.fn(),
}));
jest.mock("../src/services/insuranceService", () => ({
  resolvePolicyBenefits: jest.fn(),
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const selectionMock = jest.mocked(usePolicySelection);
const authMock = jest.mocked(useAuth);
const benefitsMock = jest.mocked(insurance.resolvePolicyBenefits);

const selection = {
  policies: [
    {
      id: "policy-synthetic",
      policyType: "medical",
      policyNumberMasked: "****-42",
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

beforeEach(() => {
  jest.clearAllMocks();
  selectionMock.mockReturnValue(selection);
  authMock.mockReturnValue({
    authorized: async (callback) => callback("synthetic-token"),
  } as ReturnType<typeof useAuth>);
});

test("beneficios consulta evidencia por fecha y diferencia contratado de ofrecido", async () => {
  benefitsMock.mockResolvedValue({
    sources: { status: "resolved", conflicts: [], uncertain: [] },
    benefits: [
      {
        benefitKey: "consulta_general",
        status: "contracted_documented",
        contracted: {
          id: "benefit-synthetic",
          benefitKey: "consulta_general",
          name: "Consulta general",
          selectionState: "selected",
          plan: null,
          limitAmount: "50000.00",
          currency: "CRC",
          sourceContractDocumentId: "contract-synthetic",
          sourcePage: 2,
          sourceQuote: "Consulta general hasta CRC 50000",
        },
        offered: [
          {
            id: "offered-synthetic",
            benefitKey: "consulta_general",
            name: "Consulta ampliada",
            selectionState: "offered",
            plan: null,
            limitAmount: null,
            currency: "CRC",
            sourceContractDocumentId: "contract-synthetic",
            sourcePage: 3,
            sourceQuote: "Opción de plan ampliado",
          },
        ],
      },
    ],
  });
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Consultar beneficios" }));

  expect(await screen.findByText("Consulta general")).toBeInTheDocument();
  expect(screen.getByText("Documentado como contratado")).toBeInTheDocument();
  expect(
    screen.getByText(/opción\(es\) ofrecida\(s\), no acreditadas/),
  ).toBeInTheDocument();
  expect(benefitsMock).toHaveBeenCalledWith(
    "policy-synthetic",
    expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    "synthetic-token",
  );
});

test("un error de resolución se muestra y no reemplaza los beneficios con datos simulados", async () => {
  benefitsMock.mockRejectedValue(new Error("sin conexión"));
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Consultar beneficios" }));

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
