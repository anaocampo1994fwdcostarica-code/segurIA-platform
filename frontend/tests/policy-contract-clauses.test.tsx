import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PolicyDetailPage } from "../src/pages/private/PoliciesPage";
import * as insurance from "../src/services/insuranceService";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/insuranceService");
jest.mock("../src/components/pdf/pdfEngine", () => ({
  openPdf: jest.fn(async () =>
    jest.requireActual("./helpers/pdfEngineMock").createFakeSession(2),
  ),
  PdfEngineError: class PdfEngineError extends Error {},
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const policy = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  policyType: "medical" as const,
  policyNumberMasked: "••••1234",
  startDate: "2026-01-01",
  endDate: null,
  renewalDate: null,
  insurerName: null,
  status: "active",
  currentVersion: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  policyNumber: "SINT-001",
  insurerOrganizationId: null,
  insuranceProductId: null,
  premiumAmount: null,
  currency: null,
  paymentFrequency: null,
  notes: null,
  versions: [],
  contractDocuments: [
    {
      id: "contract-1",
      documentId: "document-1",
      documentType: "individual_certificate",
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      confirmationStatus: "confirmed",
      sourceType: "holder_upload",
      document: {
        id: "document-1",
        filename: "certificate.pdf",
        sha256: "a".repeat(64),
        status: "ready",
      },
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthHook.mockReturnValue({
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-token"),
  });
  jest.mocked(insurance.getPolicy).mockResolvedValue({ policy });
  jest
    .mocked(insurance.listPolicyContractClauses)
    .mockResolvedValue({ clauses: [] });
  jest.mocked(insurance.addPolicyContractClause).mockResolvedValue({
    clause: {
      id: "clause-1",
      sourceContractDocumentId: "contract-1",
      clauseKey: "red_hospitalaria",
      clauseType: "network_condition",
      title: "Condición de red",
      sectionRef: "3.2",
      sourcePage: 2,
      sourceQuote: "Atención en red autorizada",
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      evidenceStatus: "literal_verified",
      sourceType: "manual",
      analysisRunId: null,
    },
  });
  jest.mocked(insurance.resolvePolicyContractClauses).mockResolvedValue({
    sources: { status: "resolved_sources", conflicts: [] },
    clauses: [
      {
        clauseKey: "red_hospitalaria",
        status: "documented",
        effective: [
          {
            id: "clause-1",
            sourceContractDocumentId: "contract-1",
            clauseKey: "red_hospitalaria",
            clauseType: "network_condition",
            title: "Condición de red",
            sectionRef: "3.2",
            sourcePage: 2,
            sourceQuote: "Atención en red autorizada",
            effectiveFrom: "2026-01-01",
            effectiveTo: null,
            evidenceStatus: "literal_verified",
            sourceType: "manual",
            analysisRunId: null,
          },
        ],
        overridden: [],
      },
    ],
  });
});

test("muestra propuestas de PolicyReader y exige confirmarlas antes de usarlas", async () => {
  const candidate = {
    id: "candidate-1",
    sourceContractDocumentId: "contract-1",
    clauseKey: "coverage_red",
    clauseType: "coverage",
    title: "Atención en red",
    sectionRef: null,
    sourcePage: 2,
    sourceQuote: "Atención en red autorizada",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    evidenceStatus: "needs_review",
    sourceType: "policy_reader",
    analysisRunId: "run-1",
  };
  jest.mocked(insurance.analyzePolicyContractDocument).mockResolvedValue({
    status: "needs_review",
    sourceDocumentId: "contract-1",
    runId: "run-1",
    mode: "simulated",
    summary: [],
    clauses: [candidate],
  });
  jest.mocked(insurance.confirmPolicyReaderClause).mockResolvedValue({
    clause: {
      ...candidate,
      evidenceStatus: "literal_verified",
    },
  });
  render(
    <MemoryRouter initialEntries={[`/asegurado/polizas/${policy.id}`]}>
      <Routes>
        <Route
          path="/asegurado/polizas/:policyId"
          element={<PolicyDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Opciones avanzadas"));
  await screen.findByRole("heading", {
    name: "Cláusulas contractuales verificables",
  });
  // El titular no ve nombres técnicos de agentes.
  expect(document.body).not.toHaveTextContent("PolicyReader");
  fireEvent.click(
    screen.getByRole("button", { name: "Analizar texto extraíble" }),
  );
  await waitFor(() =>
    expect(insurance.analyzePolicyContractDocument).toHaveBeenCalledWith(
      policy.id,
      "contract-1",
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText("Pendiente de revisión humana"),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Verificar cita y confirmar" }),
  );
  await waitFor(() =>
    expect(insurance.confirmPolicyReaderClause).toHaveBeenCalledWith(
      policy.id,
      "candidate-1",
      "synthetic-token",
    ),
  );
  expect(await screen.findByText("Cita verificada")).toBeInTheDocument();
});

test("ejecuta una lectura coordinada del expediente con consentimiento explícito de la persona", async () => {
  jest.mocked(insurance.analyzePolicyContractExpedient).mockResolvedValue({
    status: "needs_review",
    runId: "run-expedient",
    mode: "simulated",
    sourceCount: 1,
    summary: [],
    clauses: [],
  });
  render(
    <MemoryRouter initialEntries={[`/asegurado/polizas/${policy.id}`]}>
      <Routes>
        <Route
          path="/asegurado/polizas/:policyId"
          element={<PolicyDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Opciones avanzadas"));
  await screen.findByRole("heading", {
    name: "Cláusulas contractuales verificables",
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Analizar expediente confirmado" }),
  );
  await waitFor(() =>
    expect(insurance.analyzePolicyContractExpedient).toHaveBeenCalledWith(
      policy.id,
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(
      "No se obtuvo evidencia suficiente del expediente. No se usó OCR.",
    ),
  ).toBeInTheDocument();
});

test("registra citas contractuales verificables y consulta cláusulas por fecha", async () => {
  render(
    <MemoryRouter initialEntries={[`/asegurado/polizas/${policy.id}`]}>
      <Routes>
        <Route
          path="/asegurado/polizas/:policyId"
          element={<PolicyDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Opciones avanzadas"));
  await screen.findByRole("heading", {
    name: "Cláusulas contractuales verificables",
  });
  fireEvent.change(screen.getAllByLabelText("Documento fuente")[0], {
    target: { value: "contract-1" },
  });
  fireEvent.change(screen.getByLabelText("Clave de cláusula"), {
    target: { value: "red_hospitalaria" },
  });
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Condición de red" },
  });
  fireEvent.change(screen.getByLabelText("Página"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Cita literal"), {
    target: { value: "Atención en red autorizada" },
  });
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Registrar cláusula verificable" })
      .closest("form")!,
  );
  await waitFor(() =>
    expect(insurance.addPolicyContractClause).toHaveBeenCalledWith(
      policy.id,
      expect.objectContaining({ clauseKey: "red_hospitalaria", sourcePage: 2 }),
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Atención en red autorizada/),
  ).toBeInTheDocument();
  fireEvent.change(
    screen.getByLabelText(
      "Fecha del incidente o servicio para resolver cláusulas",
    ),
    {
      target: { value: "01/06/2026" },
    },
  );
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Consultar cláusulas para la fecha" })
      .closest("form")!,
  );
  await waitFor(() =>
    expect(insurance.resolvePolicyContractClauses).toHaveBeenCalledWith(
      policy.id,
      "2026-06-01",
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Estado de fuentes: resolved_sources/),
  ).toBeInTheDocument();
});

test("el registro manual ofrece deducible y copago como tipos de cláusula", async () => {
  render(
    <MemoryRouter initialEntries={[`/asegurado/polizas/${policy.id}`]}>
      <Routes>
        <Route
          path="/asegurado/polizas/:policyId"
          element={<PolicyDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Opciones avanzadas"));
  const types = await screen.findByLabelText("Tipo de cláusula");
  const values = Array.from(types.querySelectorAll("option"), (option) =>
    option.getAttribute("value"),
  );
  expect(values).toEqual(expect.arrayContaining(["deductible", "copay"]));
});
