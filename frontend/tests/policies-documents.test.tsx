import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  PoliciesPage,
  PolicyDetailPage,
} from "../src/pages/private/PoliciesPage";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import InsuranceProductsPage from "../src/pages/private/InsuranceProductsPage";
import * as insurance from "../src/services/insuranceService";
import * as ai from "../src/services/intelligenceService";
import type { ReactNode } from "react";
import { pdfBlob } from "./helpers/pdfEngineMock";
import { ApiError } from "../src/services/api";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => mockAuthHook(),
}));
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insightsService");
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
  endDate: "2027-01-01",
  renewalDate: null,
  insurerName: null,
  status: "pending_review",
  currentVersion: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const doc = {
  id: "doc-synthetic",
  classification: "individual_policy",
  category: "medical",
  filename: "medical-poliza.pdf",
  mimeType: "application/pdf",
  sizeBytes: 2048,
  sha256: "a".repeat(64),
  status: "ready",
  processingStatus: "succeeded",
  createdAt: "2026-12-01T00:00:00.000Z",
};
const detail = {
  ...policy,
  policyNumber: "SYNTHETIC-1234",
  insurerOrganizationId: null,
  insuranceProductId: null,
  premiumAmount: "120.00",
  currency: "CRC",
  paymentFrequency: "monthly",
  notes: null,
  versions: [
    {
      id: "version-pending",
      versionNumber: 2,
      effectiveFrom: "2026-12-01",
      status: "pending_review",
      document: { ...doc, category: "medical" },
    },
    {
      id: "version-old",
      versionNumber: 1,
      effectiveFrom: "2026-01-01",
      status: "superseded",
      document: { ...doc, id: "doc-old" },
    },
  ],
};
const product = {
  id: "product-synthetic",
  organizationId: "org-synthetic",
  organizationName: "Aseguradora sintética",
  policyType: "auto" as const,
  name: "Auto sintético",
  productCode: "AUTO-01",
  isActive: true,
  termsVersions: [
    {
      id: "terms-active",
      versionNumber: 1,
      effectiveFrom: "2026-01-01",
      status: "active",
      document: doc,
    },
    {
      id: "terms-draft",
      versionNumber: 2,
      effectiveFrom: "2026-12-01",
      status: "draft",
      document: doc,
    },
    {
      id: "terms-old",
      versionNumber: 0,
      effectiveFrom: "2025-01-01",
      status: "superseded",
      document: doc,
    },
  ],
};

function renderPage(element: ReactNode) {
  render(
    <MemoryRouter initialEntries={["/asegurado/polizas"]}>
      <Routes>
        <Route path="/asegurado/polizas" element={element} />
        <Route
          path="/asegurado/polizas/:policyId/analisis"
          element={<div>análisis de póliza existente</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockAuthHook.mockReturnValue({
    user: {
      id: "user-synthetic",
      fullName: "Persona Sintética",
      role: "insured",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-access-token"),
  });
  jest.clearAllMocks();
  jest
    .mocked(insurance.listInsuranceProducts)
    .mockResolvedValue({ products: [] });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest.mocked(ai.getAiConsent).mockResolvedValue({
    available: false,
    granted: false,
    document: null,
    updatedAt: null,
  } as never);
  jest
    .mocked(ai.getAnalysis)
    .mockResolvedValue({ documentData: null } as never);
  jest.mocked(insurance.getPolicy).mockResolvedValue({ policy: detail });
  jest
    .mocked(insurance.listPolicyContractClauses)
    .mockResolvedValue({ clauses: [] });
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
  jest.mocked(insurance.createPolicy).mockResolvedValue({
    policy: { id: policy.id, status: "pending_review" },
  });
  jest.mocked(insurance.addPolicyVersion).mockResolvedValue({
    version: { id: "new-version", status: "pending_review" },
  });
  jest.mocked(insurance.confirmPolicyVersion).mockResolvedValue({
    version: { id: "version-pending", status: "active" },
  });
  jest.mocked(insurance.downloadPolicyVersion).mockResolvedValue(pdfBlob());
  jest.mocked(insurance.uploadPrivateDocument).mockResolvedValue({
    document: doc,
  });
  jest.mocked(insurance.downloadDocument).mockResolvedValue(pdfBlob());
  jest.mocked(insurance.createInsuranceProduct).mockResolvedValue({
    product: product,
  });
  jest.mocked(insurance.addProductTerms).mockResolvedValue({
    version: {
      id: "new-terms",
      versionNumber: 3,
      status: "draft",
      needsReview: false,
    },
  });
  jest.mocked(insurance.publishProductTerms).mockResolvedValue({
    version: { id: "terms-draft", status: "active" },
  });
  jest.mocked(insurance.downloadProductTerms).mockResolvedValue(pdfBlob());
});

function renderDetail(openAdvanced = true) {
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
  if (openAdvanced) {
    void screen
      .findByText("Opciones avanzadas")
      .then((summary) => fireEvent.click(summary));
  }
}

test("presenta los datos del último análisis y deja las herramientas avanzadas plegadas", async () => {
  const latestVersion = detail.versions[0];
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      ...detail,
      insurerName: null,
      productName: null,
      policyNumberMasked: "",
      startDate: null,
      endDate: null,
      currentVersion: latestVersion,
    },
  });
  jest.mocked(ai.getAnalysis).mockResolvedValue({
    documentData: {
      insurer: { value: "Aseguradora Vida Plena", pageNumber: 1 },
      product: { value: "Vida Plena Salud", pageNumber: 1 },
      policyNumber: { value: "••••1234", pageNumber: 1 },
      validity: {
        value: "Del 1 de enero de 2026 al 1 de enero de 2027",
        pageNumber: 1,
      },
    },
  } as never);
  renderDetail(false);
  expect(
    await screen.findByRole("heading", { name: "Aseguradora Vida Plena" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Vida Plena Salud")).toBeInTheDocument();
  expect(screen.getByText(/Número ••••1234/)).toBeInTheDocument();
  expect(
    screen.getAllByText(/Del 1 de enero de 2026 al 1 de enero de 2027/),
  ).toHaveLength(2);
  expect(
    screen.getByRole("link", { name: "Ver resumen de mi póliza" }),
  ).toHaveAttribute(
    "href",
    `/asegurado/polizas/${policy.id}/analisis?versionId=${latestVersion.id}`,
  );
  expect(
    screen.getByText("Opciones avanzadas").closest("details"),
  ).not.toHaveAttribute("open");
  expect(
    screen.getByText("Versiones del documento original"),
  ).not.toBeVisible();
  expect(screen.queryByText("SYNTHETIC-1234")).not.toBeInTheDocument();
});

test("muestra el expediente contractual sin confirmar beneficios y permite agregar un PDF tipado", async () => {
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      ...detail,
      contractDocuments: [
        {
          id: "contract-1",
          documentId: "doc-old",
          documentType: "unclassified",
          effectiveFrom: "2026-01-01",
          effectiveTo: null,
          confirmationStatus: "unconfirmed",
          sourceType: "legacy_version",
          document: {
            id: "doc-old",
            filename: "original.pdf",
            sha256: "a".repeat(64),
            status: "ready",
          },
        },
      ],
    },
  });
  jest.mocked(insurance.addContractDocument).mockResolvedValue({
    document: {
      id: "contract-2",
      documentId: "doc-new",
      documentType: "individual_certificate",
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      confirmationStatus: "unconfirmed",
      sourceType: "holder_upload",
      document: {
        id: "doc-new",
        filename: "certificate.pdf",
        sha256: "b".repeat(64),
        status: "ready",
      },
    },
  });
  renderDetail();
  expect(
    await screen.findByText("Documento anterior sin clasificar"),
  ).toBeInTheDocument();
  const file = new File(["%PDF-sintetico"], "certificate.pdf", {
    type: "application/pdf",
  });
  await userEvent.setup().upload(screen.getByLabelText("Documento PDF"), file);
  await userEvent
    .setup()
    .selectOptions(
      screen.getByLabelText("Tipo de documento"),
      "individual_certificate",
    );
  fireEvent.click(
    screen.getByRole("button", { name: "Agregar documento contractual" }),
  );
  await waitFor(() =>
    expect(insurance.addContractDocument).toHaveBeenCalledWith(
      policy.id,
      expect.objectContaining({ documentType: "individual_certificate" }),
      file,
      "synthetic-access-token",
    ),
  );
});

test("consulta beneficios por fecha y distingue oferta de contratación documentada", async () => {
  jest.mocked(insurance.resolvePolicyBenefits).mockResolvedValue({
    sources: { status: "resolved_sources", conflicts: [], uncertain: [] },
    benefits: [
      {
        benefitKey: "suma_asegurada",
        status: "contracted_documented",
        contracted: {
          id: "b1",
          benefitKey: "suma_asegurada",
          name: "Suma asegurada",
          selectionState: "contracted",
          plan: "100 millones",
          limitAmount: "100000000.00",
          currency: "CRC",
          sourceContractDocumentId: "certificate",
          sourcePage: 1,
          sourceQuote: "Certificado plan 100000000",
        },
        offered: ["100", "250", "500"].map((plan) => ({
          id: plan,
          benefitKey: "suma_asegurada",
          name: "Suma asegurada",
          selectionState: "offered",
          plan,
          limitAmount: null,
          currency: "CRC",
          sourceContractDocumentId: "general",
          sourcePage: 1,
          sourceQuote: "Planes ofrecidos",
        })),
      },
    ],
  });
  renderDetail();
  await screen.findByRole("heading", {
    name: "Beneficios y opciones documentadas",
  });
  fireEvent.change(screen.getByLabelText("Fecha del incidente o servicio"), {
    target: { value: "01/06/2026" },
  });
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Consultar beneficios para la fecha" })
      .closest("form")!,
  );
  await waitFor(() =>
    expect(insurance.resolvePolicyBenefits).toHaveBeenCalledWith(
      policy.id,
      "2026-06-01",
      "synthetic-access-token",
    ),
  );
  expect(
    await screen.findByText(/Estado de fuentes: resolved_sources/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Contratado según documento: 100000000.00/),
  ).toBeInTheDocument();
  expect(screen.getByText(/Opciones ofrecidas: 3/)).toBeInTheDocument();
});

test("muestra pólizas solo desde el servicio autenticado", async () => {
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  renderPage(<PoliciesPage />);
  expect(
    await screen.findByRole("heading", { name: "Médico · ••••1234" }),
  ).toBeInTheDocument();
  expect(insurance.listPolicies).toHaveBeenCalledWith("synthetic-access-token");
});

describe("lista de pólizas desde el inicio (#mis-polizas)", () => {
  const renderAt = (entry: string) =>
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/asegurado/polizas" element={<PoliciesPage />} />
        </Routes>
      </MemoryRouter>,
    );
  const details = () =>
    screen
      .getByText("Mis pólizas", { selector: "summary" })
      .closest("details") as HTMLDetailsElement;

  test("con el ancla, la lista llega abierta y con su identificador", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [policy] });
    renderAt("/asegurado/polizas#mis-polizas");
    expect(
      await screen.findByRole("heading", { name: "Médico · ••••1234" }),
    ).toBeVisible();
    expect(details()).toHaveAttribute("id", "mis-polizas");
    expect(details().open).toBe(true);
    expect(details()).toHaveFocus();
    expect(details()).toHaveClass("policy-list--first");
  });

  test("sin el ancla, la lista sigue plegada como antes", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [policy] });
    renderAt("/asegurado/polizas");
    await screen.findByText("Mis pólizas", { selector: "summary" });
    expect(details().open).toBe(false);
  });
});

test("carga una p\u00f3liza sint\u00e9tica sin pedir datos que debe extraer el an\u00e1lisis", async () => {
  const user = userEvent.setup();
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest.mocked(insurance.createPolicy).mockResolvedValue({
    policy: {
      id: policy.id,
      versionId: "version-new",
      status: "pending_review",
    },
  });
  renderPage(<PoliciesPage />);
  await screen.findByText("A\u00fan no hay p\u00f3lizas registradas.");
  expect(
    screen.getByRole("heading", { name: "Analizar mi p\u00f3liza" }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("N\u00famero de p\u00f3liza")).toBeNull();
  const fileInput = screen.getByLabelText(
    "Arrastre o seleccione su PDF",
  ) as HTMLInputElement;
  await user.upload(
    fileInput,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(fileInput.closest("form")!);
  await waitFor(() =>
    expect(insurance.createPolicy).toHaveBeenCalledWith(
      { policyType: "medical" },
      expect.any(File),
      "synthetic-access-token",
    ),
  );
});

test("abre el análisis ya guardado cuando el PDF seleccionado está duplicado", async () => {
  const user = userEvent.setup();
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest
    .mocked(ai.getAnalysis)
    .mockResolvedValue({ status: "not_started" } as never);
  jest.mocked(insurance.createPolicy).mockRejectedValue(
    new ApiError("http", "duplicate", {
      status: 409,
      code: "DUPLICATE_POLICY_DOCUMENT",
      detalles: { policyId: policy.id, versionId: "version-existing" },
    }),
  );
  renderPage(<PoliciesPage />);
  await screen.findByText("Aún no hay pólizas registradas.");
  const input = screen.getByLabelText("Arrastre o seleccione su PDF");
  await user.upload(
    input,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  expect(
    await screen.findByText("análisis de póliza existente"),
  ).toBeInTheDocument();
  expect(ai.analyzePolicy).not.toHaveBeenCalled();
});

test("gestor usa la vista institucional sin mostrar textos de documentos privados", async () => {
  mockAuthHook.mockReturnValue({
    user: {
      id: "manager-synthetic",
      fullName: "Gestora Sintética",
      role: "insurer_manager",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-manager-token"),
  });
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Documentos institucionales" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/No puede consultar documentos privados de asegurados/),
  ).toBeInTheDocument();
});

test("muestra los errores de carga y de registro, y valida la ausencia de PDF", async () => {
  jest
    .mocked(insurance.listPolicies)
    .mockRejectedValueOnce(new Error("synthetic offline"));
  renderPage(<PoliciesPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar sus pólizas.",
  );
  // Un fallo no se presenta como lista vacía.
  expect(screen.queryByText("Aún no hay pólizas registradas.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Aún no hay pólizas registradas.");
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Analizar mi p\u00f3liza" })
      .closest("form")!,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Seleccione el PDF original de su p\u00f3liza.",
  );

  jest
    .mocked(insurance.createPolicy)
    .mockRejectedValueOnce(new Error("synthetic failure"));
  const input = screen.getByLabelText(
    "Arrastre o seleccione su PDF",
  ) as HTMLInputElement;
  await userEvent.upload(
    input,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar el documento. Revise el PDF e intente nuevamente.",
  );
});

test("gestiona detalle, confirmación, versiones, vista PDF y fallos sin perder el original", async () => {
  const user = userEvent.setup();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: jest.fn(() => "blob:synthetic-policy"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: jest.fn(),
  });
  renderDetail();
  expect(
    await screen.findByRole("heading", { name: "No consta en el documento" }),
  ).toBeInTheDocument();
  expect(screen.getByText("₡120,00")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Confirmar versión" }));
  await waitFor(() =>
    expect(insurance.confirmPolicyVersion).toHaveBeenCalledWith(
      policy.id,
      "version-pending",
      "synthetic-access-token",
    ),
  );
  await user.click(screen.getAllByRole("button", { name: "Ver PDF" })[0]);
  expect(
    await screen.findByRole("dialog", { name: "Vista del PDF original" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Cerrar vista" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  const input = screen.getByLabelText("PDF original") as HTMLInputElement;
  await user.upload(
    input,
    new File(["%PDF-nueva-version"], "next.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  await waitFor(() =>
    expect(insurance.addPolicyVersion).toHaveBeenCalledWith(
      policy.id,
      "",
      expect.any(File),
      "synthetic-access-token",
    ),
  );
  jest
    .mocked(insurance.confirmPolicyVersion)
    .mockRejectedValueOnce(new Error("synthetic failure"));
  await user.click(screen.getByRole("button", { name: "Confirmar versión" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo confirmar la versión.",
  );
});

// La carga del asegurado ahora es la biblioteca «Mis documentos» (documents-library.test.tsx).

describe("subir una versión nueva pide su análisis (R138, ADR 0034 enmienda 2)", () => {
  const consent = (granted: boolean) =>
    jest.mocked(ai.getAiConsent).mockResolvedValue({
      available: true,
      granted,
      document: null,
      updatedAt: null,
    } as never);
  async function uploadVersion() {
    const user = userEvent.setup();
    renderDetail();
    await screen.findByRole("heading", { name: "No consta en el documento" });
    const input = screen.getByLabelText("PDF original") as HTMLInputElement;
    await user.upload(
      input,
      new File(["%PDF-nueva-version"], "next.pdf", { type: "application/pdf" }),
    );
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(insurance.addPolicyVersion).toHaveBeenCalled());
  }

  test("con IA autorizada analiza la versión recién subida", async () => {
    consent(true);
    jest.mocked(ai.analyzePolicy).mockResolvedValue({} as never);
    await uploadVersion();
    await waitFor(() =>
      expect(ai.analyzePolicy).toHaveBeenCalledWith(
        "synthetic-access-token",
        { policyId: policy.id, versionId: "new-version" },
        false,
      ),
    );
  });

  test("sin autorización de IA no llama al análisis", async () => {
    consent(false);
    await uploadVersion();
    await waitFor(() => expect(ai.getAiConsent).toHaveBeenCalled());
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
  });

  test("si el análisis falla, el error se descarta sin reintento (R139) y la versión queda guardada", async () => {
    consent(true);
    jest.mocked(ai.analyzePolicy).mockRejectedValue(new Error("synthetic"));
    await uploadVersion();
    await waitFor(() => expect(ai.analyzePolicy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(insurance.addPolicyVersion).toHaveBeenCalledTimes(1);
    expect(ai.analyzePolicy).toHaveBeenCalledTimes(1);
  });
});

test("gestor crea producto, carga y publica condiciones, y consulta su PDF institucional", async () => {
  const user = userEvent.setup();
  mockAuthHook.mockReturnValue({
    user: {
      id: "manager-synthetic",
      fullName: "Gestora",
      role: "insurer_manager",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("manager-token"),
  });
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: jest.fn(() => "blob:synthetic-terms"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: jest.fn(),
  });
  jest
    .mocked(insurance.listInsuranceProducts)
    .mockResolvedValue({ products: [product] });
  render(
    <MemoryRouter>
      <InsuranceProductsPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Auto sintético" }),
  ).toBeInTheDocument();
  await user.type(screen.getByLabelText("Nombre del producto"), "Auto nuevo");
  await user.type(screen.getByLabelText("Código del producto"), "AUTO-02");
  fireEvent.submit(
    screen.getByLabelText("Código del producto").closest("form")!,
  );
  await waitFor(() =>
    expect(insurance.createInsuranceProduct).toHaveBeenCalledWith(
      { policyType: "medical", name: "Auto nuevo", productCode: "AUTO-02" },
      "manager-token",
    ),
  );

  const fileInput = screen.getAllByLabelText(
    "PDF institucional",
  )[0] as HTMLInputElement;
  await user.upload(
    fileInput,
    new File(["%PDF-terms"], "terms.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(fileInput.closest("form")!);
  await waitFor(() =>
    expect(insurance.addProductTerms).toHaveBeenCalledWith(
      product.id,
      "",
      expect.any(File),
      "manager-token",
    ),
  );
  await user.click(screen.getByRole("button", { name: "Publicar" }));
  await waitFor(() =>
    expect(insurance.publishProductTerms).toHaveBeenCalledWith(
      product.id,
      "terms-draft",
      "manager-token",
    ),
  );
  await user.click(screen.getAllByRole("button", { name: "Ver PDF" })[0]);
  expect(
    await screen.findByRole("dialog", { name: "Condiciones del producto" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Cerrar vista" }));
  expect(insurance.downloadProductTerms).toHaveBeenCalledWith(
    product.id,
    "terms-active",
    "manager-token",
  );
});

test("documentos institucionales: confirma 'Documento guardado' y traduce el 503 de almacenamiento", async () => {
  const user = userEvent.setup();
  mockAuthHook.mockReturnValue({
    user: {
      id: "manager-synthetic",
      fullName: "Gestora",
      role: "insurer_manager",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-access-token"),
  });
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  const input = (await screen.findByLabelText(
    "PDF institucional",
  )) as HTMLInputElement;
  const form = input.closest("form")!;
  await user.upload(
    input,
    new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(form);
  expect(await screen.findByText("Documento guardado")).toBeInTheDocument();

  jest.mocked(insurance.uploadPrivateDocument).mockRejectedValueOnce(
    new ApiError("http", "crudo", {
      status: 503,
      code: "DOCUMENT_STORAGE_UNAVAILABLE",
    }),
  );
  await user.upload(
    screen.getByLabelText("PDF institucional"),
    new File(["%PDF-1.4"], "b.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(form);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar el documento en el almacenamiento privado. Inténtelo de nuevo; si persiste, contacte a soporte.",
  );
});

describe("Analizar mi póliza: la póliza confirmada va primero", () => {
  const confirmed = {
    ...policy,
    id: "9f3a2b1c-aaaa-4bbb-8ccc-123456789abc",
    status: "active",
    insurerName: "SegurVida Costa Rica S.A. (ficticia)",
    productName: "Médico Integral Empresarial",
    currentVersion: {
      id: "version-confirmada",
      versionNumber: 2,
      effectiveFrom: "2026-01-01",
      status: "active",
      document: doc,
    },
  };
  const pending = { ...policy, id: "pendiente-1", currentVersion: null };
  const renderAt = () =>
    render(
      <MemoryRouter initialEntries={["/asegurado/polizas"]}>
        <Routes>
          <Route path="/asegurado/polizas" element={<PoliciesPage />} />
        </Routes>
      </MemoryRouter>,
    );

  test("con una póliza confirmada se muestra primero, con «Ver análisis» y «Subir nueva versión»", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [pending, confirmed] as never });
    renderAt();
    const heading = await screen.findByRole("heading", {
      name: "Su póliza confirmada",
    });
    const region = heading.closest("section")!;
    expect(region).toHaveTextContent("SegurVida Costa Rica S.A. (ficticia)");
    expect(region).toHaveTextContent("Médico Integral Empresarial");
    expect(region).toHaveTextContent("Vigente");
    expect(
      within(region).getByRole("link", { name: "Ver análisis" }),
    ).toHaveAttribute(
      "href",
      `/asegurado/polizas/${confirmed.id}/analisis?versionId=version-confirmada`,
    );
    expect(
      within(region).getByRole("link", { name: "Subir nueva versión" }),
    ).toHaveAttribute(
      "href",
      `/asegurado/polizas/${confirmed.id}#nueva-version`,
    );
    // Va antes que la carga de un documento, que pasa a ser una acción secundaria plegada.
    const upload = screen.getByText("Cargue el documento de su póliza");
    expect(
      heading.compareDocumentPosition(upload) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const secondary = upload.closest("details") as HTMLDetailsElement;
    expect(secondary).not.toBeNull();
    expect(secondary.open).toBe(false);
    expect(
      within(secondary).getByText("Cargar otra póliza", {
        selector: "summary",
      }),
    ).toBeInTheDocument();
  });

  test("sin póliza confirmada, la carga sigue siendo lo principal", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [pending] as never });
    renderAt();
    await screen.findByRole("heading", { name: "Médico · ••••1234" });
    expect(
      screen.queryByRole("heading", { name: "Su póliza confirmada" }),
    ).not.toBeInTheDocument();
    const upload = screen.getByText("Cargue el documento de su póliza");
    expect(upload.closest("details")).toBeNull();
  });

  test("si no se pueden cargar las pólizas, igual se puede cargar un documento", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockRejectedValue(new Error("sin conexión"));
    renderAt();
    expect(
      await screen.findByText("Cargue el documento de su póliza"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Su póliza confirmada" }),
    ).not.toBeInTheDocument();
  });

  test("«Subir nueva versión» abre el formulario de versiones en el detalle", async () => {
    jest.mocked(insurance.getPolicy).mockResolvedValue({
      policy: { ...detail, ...confirmed, versions: [], contractDocuments: [] },
    } as never);
    render(
      <MemoryRouter
        initialEntries={[`/asegurado/polizas/${policy.id}#nueva-version`]}
      >
        <Routes>
          <Route
            path="/asegurado/polizas/:policyId"
            element={<PolicyDetailPage />}
          />
        </Routes>
      </MemoryRouter>,
    );
    const form = await screen.findByRole("heading", {
      name: "Agregar una nueva versión",
    });
    expect(form).toHaveAttribute("id", "nueva-version");
    expect(
      (
        screen
          .getByText("Opciones avanzadas")
          .closest("details") as HTMLDetailsElement
      ).open,
    ).toBe(true);
  });
});
