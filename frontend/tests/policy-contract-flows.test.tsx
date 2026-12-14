// Flujos del expediente contractual de PoliciesPage: cada acción conserva el aviso del titular
// cuando el servicio falla y envía solo los campos opcionales que la persona completó.
// Datos sintéticos; los servicios están simulados.
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const contractDocument = (
  id: string,
  documentType: string,
  confirmationStatus: string,
  filename: string,
) => ({
  id,
  documentId: `document-${id}`,
  documentType,
  effectiveFrom: null,
  effectiveTo: null,
  confirmationStatus,
  sourceType: "holder_upload",
  document: {
    id: `document-${id}`,
    filename,
    sha256: "a".repeat(64),
    status: "ready",
  },
});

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
    contractDocument(
      "c1",
      "individual_certificate",
      "confirmed",
      "certificado.pdf",
    ),
    contractDocument("c2", "general_conditions", "pending", "condiciones.pdf"),
    contractDocument("c3", "unclassified", "pending", "anterior.pdf"),
  ],
};

const candidate = {
  id: "candidate-1",
  sourceContractDocumentId: "c1",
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

const fail = new Error("synthetic failure");

async function openAdvanced() {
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
  await screen.findByRole("heading", { name: "Expediente contractual" });
}
const formOf = (buttonName: string) =>
  screen.getByRole("button", { name: buttonName }).closest("form")!;
const alertText = async (text: string) =>
  expect(await screen.findByRole("alert")).toHaveTextContent(text);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthHook.mockReturnValue({
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-token"),
  });
  jest.mocked(insurance.getPolicy).mockResolvedValue({ policy } as never);
  jest
    .mocked(insurance.listPolicyContractClauses)
    .mockResolvedValue({ clauses: [] });
});

describe("documentos del expediente", () => {
  test("un documento sin clasificar no ofrece análisis ni confirmación; uno sin confirmar ofrece confirmar", async () => {
    await openAdvanced();
    expect(
      screen.getByText("Documento anterior sin clasificar"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Analizar texto extraíble" }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: "Confirmar revisión del titular" }),
    ).toHaveLength(1);
  });

  test("confirma la revisión con página y cita y recarga la póliza", async () => {
    jest
      .mocked(insurance.confirmContractDocument)
      .mockResolvedValue({} as never);
    await openAdvanced();
    fireEvent.change(
      screen.getByLabelText("Página de evidencia de condiciones.pdf"),
      {
        target: { value: "3" },
      },
    );
    fireEvent.change(screen.getByLabelText("Cita literal de condiciones.pdf"), {
      target: { value: "Cita sintética" },
    });
    fireEvent.submit(formOf("Confirmar revisión del titular"));
    await waitFor(() =>
      expect(insurance.confirmContractDocument).toHaveBeenCalledWith(
        policy.id,
        "c2",
        3,
        "Cita sintética",
        "synthetic-token",
      ),
    );
    await waitFor(() => expect(insurance.getPolicy).toHaveBeenCalledTimes(2));
  });

  test("si la confirmación falla muestra el aviso", async () => {
    jest.mocked(insurance.confirmContractDocument).mockRejectedValue(fail);
    await openAdvanced();
    fireEvent.submit(formOf("Confirmar revisión del titular"));
    await alertText("No se pudo verificar la cita del PDF.");
  });

  test("sin PDF no agrega el documento contractual", async () => {
    await openAdvanced();
    fireEvent.submit(formOf("Agregar documento contractual"));
    await alertText("Seleccione un PDF contractual.");
    expect(insurance.addContractDocument).not.toHaveBeenCalled();
  });

  test("agrega el documento con sus vigencias opcionales, y sin ellas las omite", async () => {
    jest.mocked(insurance.addContractDocument).mockResolvedValue({} as never);
    const user = userEvent.setup();
    await openAdvanced();
    const form = formOf("Agregar documento contractual");
    const file = (name: string) =>
      new File(["%PDF-sintetico"], name, { type: "application/pdf" });
    await user.upload(form.querySelector('input[type="file"]')!, file("a.pdf"));
    fireEvent.change(
      within(form).getByLabelText("Vigencia inicial declarada"),
      {
        target: { value: "01/01/2026" },
      },
    );
    fireEvent.change(within(form).getByLabelText("Vigencia final declarada"), {
      target: { value: "31/12/2026" },
    });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(insurance.addContractDocument).toHaveBeenLastCalledWith(
        policy.id,
        {
          documentType: "general_conditions",
          effectiveFrom: "2026-01-01",
          effectiveTo: "2026-12-31",
        },
        expect.any(File),
        "synthetic-token",
      ),
    );
    await user.upload(
      formOf("Agregar documento contractual").querySelector(
        'input[type="file"]',
      )!,
      file("b.pdf"),
    );
    fireEvent.submit(formOf("Agregar documento contractual"));
    await waitFor(() =>
      expect(insurance.addContractDocument).toHaveBeenLastCalledWith(
        policy.id,
        {
          documentType: "general_conditions",
          effectiveFrom: undefined,
          effectiveTo: undefined,
        },
        expect.any(File),
        "synthetic-token",
      ),
    );
  });

  test("si agregar el documento falla muestra el aviso", async () => {
    jest.mocked(insurance.addContractDocument).mockRejectedValue(fail);
    const user = userEvent.setup();
    await openAdvanced();
    const form = formOf("Agregar documento contractual");
    await user.upload(
      form.querySelector('input[type="file"]')!,
      new File(["%PDF-sintetico"], "a.pdf", { type: "application/pdf" }),
    );
    fireEvent.submit(form);
    await alertText("No pudimos agregar el documento contractual.");
  });
});

describe("análisis del expediente", () => {
  test("sin evidencia suficiente lo dice y no inventa propuestas", async () => {
    jest.mocked(insurance.analyzePolicyContractDocument).mockResolvedValue({
      status: "needs_review",
      sourceDocumentId: "c1",
      runId: "r",
      mode: "simulated",
      summary: [],
      clauses: [],
    });
    await openAdvanced();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Analizar texto extraíble" })[0],
    );
    expect(
      await screen.findByText(
        "No se obtuvo evidencia suficiente. No se usó OCR.",
      ),
    ).toBeInTheDocument();
  });

  test("si el análisis de un documento o del expediente falla muestra el aviso", async () => {
    jest
      .mocked(insurance.analyzePolicyContractDocument)
      .mockRejectedValue(fail);
    jest
      .mocked(insurance.analyzePolicyContractExpedient)
      .mockRejectedValue(fail);
    await openAdvanced();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Analizar texto extraíble" })[0],
    );
    await alertText("No se pudo analizar el texto de este documento.");
    fireEvent.click(
      screen.getByRole("button", { name: "Analizar expediente confirmado" }),
    );
    await alertText("No se pudo analizar el expediente contractual.");
  });

  test("sin evidencia en el expediente lo dice", async () => {
    jest.mocked(insurance.analyzePolicyContractExpedient).mockResolvedValue({
      status: "needs_review",
      runId: "r",
      mode: "simulated",
      sourceCount: 1,
      summary: [],
      clauses: [],
    });
    await openAdvanced();
    fireEvent.click(
      screen.getByRole("button", { name: "Analizar expediente confirmado" }),
    );
    expect(
      await screen.findByText(
        "No se obtuvo evidencia suficiente del expediente. No se usó OCR.",
      ),
    ).toBeInTheDocument();
  });

  test("si confirmar una cita propuesta falla conserva la propuesta y avisa", async () => {
    jest.mocked(insurance.analyzePolicyContractDocument).mockResolvedValue({
      status: "needs_review",
      sourceDocumentId: "c1",
      runId: "run-1",
      mode: "simulated",
      summary: [],
      clauses: [candidate],
    } as never);
    jest.mocked(insurance.confirmPolicyReaderClause).mockRejectedValue(fail);
    await openAdvanced();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Analizar texto extraíble" })[0],
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Verificar cita y confirmar" }),
    );
    await alertText("No se pudo confirmar la cita propuesta.");
    expect(
      screen.getByText("Pendiente de revisión humana"),
    ).toBeInTheDocument();
  });
});

describe("cláusulas y beneficios", () => {
  test("registra una cláusula con sus campos opcionales y si falla avisa", async () => {
    jest.mocked(insurance.addPolicyContractClause).mockRejectedValue(fail);
    await openAdvanced();
    fireEvent.change(
      screen.getByLabelText("Documento fuente", { selector: "#clause-source" }),
      {
        target: { value: "c1" },
      },
    );
    fireEvent.change(screen.getByLabelText("Clave de cláusula"), {
      target: { value: "k" },
    });
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "T" },
    });
    fireEvent.change(screen.getByLabelText("Sección o cláusula"), {
      target: { value: "3.2" },
    });
    fireEvent.change(screen.getByLabelText("Página"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByLabelText("Cita literal"), {
      target: { value: "Q" },
    });
    fireEvent.change(screen.getByLabelText("Vigencia inicial de la cláusula"), {
      target: { value: "01/01/2026" },
    });
    fireEvent.change(screen.getByLabelText("Vigencia final de la cláusula"), {
      target: { value: "31/12/2026" },
    });
    fireEvent.submit(formOf("Registrar cláusula verificable"));
    await waitFor(() =>
      expect(insurance.addPolicyContractClause).toHaveBeenCalledWith(
        policy.id,
        expect.objectContaining({
          sectionRef: "3.2",
          effectiveFrom: "2026-01-01",
          effectiveTo: "2026-12-31",
        }),
        "synthetic-token",
      ),
    );
    await alertText("No se pudo verificar la cita de la cláusula.");
  });

  test("si resolver cláusulas o beneficios por fecha falla muestra el aviso", async () => {
    jest.mocked(insurance.resolvePolicyContractClauses).mockRejectedValue(fail);
    jest.mocked(insurance.resolvePolicyBenefits).mockRejectedValue(fail);
    await openAdvanced();
    fireEvent.submit(formOf("Consultar cláusulas para la fecha"));
    await alertText("No se pudo resolver la evidencia contractual.");
    fireEvent.submit(formOf("Consultar beneficios para la fecha"));
    await alertText("No se pudo resolver el contrato para esa fecha.");
  });

  test("registra la evidencia de un beneficio con límite y moneda; si falla avisa", async () => {
    jest.mocked(insurance.addPolicyBenefit).mockRejectedValueOnce(fail);
    jest.mocked(insurance.addPolicyBenefit).mockResolvedValue({} as never);
    await openAdvanced();
    fireEvent.change(screen.getByLabelText("Límite literal"), {
      target: { value: "1000000" },
    });
    fireEvent.change(screen.getByLabelText("Moneda"), {
      target: { value: "CRC" },
    });
    fireEvent.submit(formOf("Registrar evidencia de beneficio"));
    await waitFor(() =>
      expect(insurance.addPolicyBenefit).toHaveBeenCalledWith(
        policy.id,
        expect.objectContaining({ limitAmount: "1000000", currency: "CRC" }),
        "synthetic-token",
      ),
    );
    await alertText("No se pudo verificar la evidencia del beneficio.");
    fireEvent.submit(formOf("Registrar evidencia de beneficio"));
    await waitFor(() =>
      expect(insurance.addPolicyBenefit).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
