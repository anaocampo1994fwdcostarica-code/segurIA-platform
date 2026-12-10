import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  PoliciesPage,
  PolicyDetailPage,
} from "../src/pages/private/PoliciesPage";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import InsuranceProductsPage from "../src/pages/private/InsuranceProductsPage";
import * as insurance from "../src/services/insuranceService";
import type { ReactNode } from "react";
import { pdfBlob } from "./helpers/pdfEngineMock";
import { ApiError } from "../src/services/api";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => mockAuthHook(),
}));
jest.mock("../src/services/insuranceService");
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

function renderDetail() {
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
}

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

test("envía registro y PDF sintéticos mediante el flujo protegido", async () => {
  const user = userEvent.setup();
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest
    .mocked(insurance.createPolicy)
    .mockResolvedValue({ policy: { id: policy.id, status: "pending_review" } });
  renderPage(<PoliciesPage />);
  await screen.findByText("Aún no hay pólizas registradas.");
  await user.selectOptions(screen.getByLabelText("Tipo de seguro"), "auto");
  await user.type(screen.getByLabelText("Número de póliza"), "SINT-123456");
  const fileInput = screen.getByLabelText("PDF original") as HTMLInputElement;
  await user.upload(
    fileInput,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  expect(fileInput.files).toHaveLength(1);
  fireEvent.submit(fileInput.closest("form")!);
  await waitFor(() =>
    expect(insurance.createPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        policyType: "auto",
        policyNumber: "SINT-123456",
      }),
      expect.any(File),
      "synthetic-access-token",
    ),
  );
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
  fireEvent.submit(screen.getByText("Guardar póliza").closest("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Seleccione el PDF original",
  );

  jest
    .mocked(insurance.createPolicy)
    .mockRejectedValueOnce(new Error("synthetic failure"));
  const input = screen.getByLabelText("PDF original") as HTMLInputElement;
  await userEvent.upload(
    input,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos registrar la póliza.",
  );
});

test("selecciona un producto compatible con el tipo de póliza y envía su organización", async () => {
  const user = userEvent.setup();
  jest.mocked(insurance.listInsuranceProducts).mockResolvedValue({
    products: [product],
  });
  renderPage(<PoliciesPage />);
  await screen.findByText("Aún no hay pólizas registradas.");
  await user.selectOptions(screen.getByLabelText("Tipo de seguro"), "auto");
  await user.selectOptions(
    screen.getByLabelText("Producto asegurador (opcional)"),
    product.id,
  );
  await user.type(screen.getByLabelText("Número de póliza"), "SYNTH-90");
  const input = screen.getByLabelText("PDF original") as HTMLInputElement;
  await user.upload(
    input,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  await waitFor(() =>
    expect(insurance.createPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        policyType: "auto",
        insuranceProductId: product.id,
        insurerOrganizationId: product.organizationId,
      }),
      expect.any(File),
      "synthetic-access-token",
    ),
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
    await screen.findByRole("heading", { name: "Póliza" }),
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

test("asegurado carga y descarga sus documentos privados, incluidos los que requieren revisión", async () => {
  const user = userEvent.setup();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: jest.fn(() => "blob:synthetic-document"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: jest.fn(),
  });
  jest.mocked(insurance.listDocuments).mockResolvedValue({
    documents: [
      doc,
      { ...doc, id: "private-doc", processingStatus: "needs_review" },
    ],
  });
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  expect((await screen.findAllByText(/PDF sin texto/)).length).toBeGreaterThan(
    0,
  );
  fireEvent.submit(screen.getByText("Guardar documento").closest("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Seleccione un PDF",
  );
  const input = screen.getByLabelText("PDF personal") as HTMLInputElement;
  await user.upload(
    input,
    new File(["%PDF-personal"], "private.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(input.closest("form")!);
  await waitFor(() =>
    expect(insurance.uploadPrivateDocument).toHaveBeenCalledWith(
      "personal_private",
      expect.any(File),
      "synthetic-access-token",
    ),
  );
  await user.click(screen.getAllByRole("button", { name: "Ver PDF" })[0]);
  expect(
    await screen.findByRole("dialog", { name: "Vista del PDF" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Cerrar vista" }));
  expect(insurance.downloadDocument).toHaveBeenCalledWith(
    doc.id,
    "synthetic-access-token",
  );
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

test("documentos: confirma 'Documento guardado' y traduce el 503 de almacenamiento", async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  const input = (await screen.findByLabelText(
    "PDF personal",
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
    screen.getByLabelText("PDF personal"),
    new File(["%PDF-1.4"], "b.pdf", { type: "application/pdf" }),
  );
  fireEvent.submit(form);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar el documento en el almacenamiento privado. Inténtelo de nuevo; si persiste, contacte a soporte.",
  );
});
