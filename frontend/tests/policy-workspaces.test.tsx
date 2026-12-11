import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "../src/auth/useAuth";
import { usePolicySelection } from "../src/hooks/usePolicySelection";
import PreAnalysisPage from "../src/pages/private/PreAnalysisPage";
import type { PolicySelection } from "../src/hooks/usePolicySelection";

jest.mock("../src/hooks/usePolicySelection", () => ({
  usePolicySelection: jest.fn(),
}));
jest.mock("../src/auth/useAuth", () => ({ useAuth: jest.fn() }));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const selectionMock = jest.mocked(usePolicySelection);
const authMock = jest.mocked(useAuth);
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

beforeEach(() => {
  jest.clearAllMocks();
  selectionMock.mockReturnValue(selection);
  authMock.mockReturnValue({ authorized } as ReturnType<typeof useAuth>);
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
