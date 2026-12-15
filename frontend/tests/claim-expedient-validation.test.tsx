import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import ClaimExpedient from "../src/components/claims/ClaimExpedient";
import * as claims from "../src/services/claimsService";
import * as catalogs from "../src/services/catalogService";
import * as insurance from "../src/services/insuranceService";
import { ApiError } from "../src/services/api";

const mockAuthorized = jest.fn((action: (token: string) => unknown) =>
  Promise.resolve(action("synthetic-token")),
);
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => ({ authorized: mockAuthorized }),
}));
jest.mock("../src/auth/sessionCoordinator", () => ({
  StaleSessionError: class StaleSessionError extends Error {},
}));
jest.mock("../src/services/aiErrors", () => ({
  describeAiError: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("../src/services/apiErrors", () => ({
  describeApiError: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/components/pdf/PdfViewer", () => ({
  __esModule: true,
  default: ({
    loadBlob,
    title,
  }: {
    loadBlob: () => Promise<Blob>;
    title: string;
  }) => (
    <div role="dialog" aria-label={title}>
      <button
        onClick={() =>
          void loadBlob().then((blob) => {
            globalThis.document.body.dataset.previewSize = String(blob.size);
          })
        }
      >
        Leer vista previa
      </button>
    </div>
  ),
}));
jest.mock("../src/services/claimsService");
jest.mock("../src/services/catalogService", () => ({
  listCatalog: jest.fn(async () => ({
    items: [
      {
        id: "type-other",
        code: "other",
        label: "Otro documento",
        catalogCode: "document_type",
        scope: "global",
        parentId: null,
        sortOrder: 0,
        isActive: true,
        value: null,
        source: null,
      },
      {
        id: "type-invoice",
        code: "invoice",
        label: "Factura",
        catalogCode: "document_type",
        scope: "global",
        parentId: null,
        sortOrder: 1,
        isActive: true,
        value: null,
        source: null,
      },
    ],
  })),
}));
jest.mock("../src/services/insuranceService");

const claimId = "claim-synthetic";
const categoryId = "type-other";
const invoiceId = "type-invoice";
const pdfDocument = {
  id: "doc-pdf",
  filename: "factura.pdf",
  mimeType: "application/pdf",
  sizeBytes: 256,
  sha256: "a".repeat(64),
  status: "ready",
  pageCount: 2,
  position: 0,
  included: true,
  documentType: { id: categoryId, code: "other", label: "Otro documento" },
  createdAt: "2026-12-01T00:00:00Z",
};
const imageDocument = {
  id: "doc-png",
  filename: "recibo.png",
  mimeType: "image/png",
  sizeBytes: 64,
  sha256: "b".repeat(64),
  status: "ready",
  pageCount: 1,
  position: 1,
  included: true,
  documentType: { id: categoryId, code: "other", label: "Otro documento" },
  createdAt: "2026-12-01T00:00:00Z",
};
const version = {
  id: "version-1",
  documentId: "generated-pdf",
  filename: "expediente-v1.pdf",
  versionNumber: 1,
  sha256: "c".repeat(64),
  pageCount: 3,
  manifest: { schemaVersion: 1 as const, pageCount: 3, documents: [] },
  createdAt: "2026-12-01T00:00:00Z",
};
const emptyExpedient = {
  insurer: { name: null, verification: "not_verified" as const },
  documents: [],
  versions: [],
};
const populatedExpedient = {
  ...emptyExpedient,
  documents: [pdfDocument, imageDocument],
  versions: [version],
};
const catalogItems = [
  { id: categoryId, code: "other", label: "Otro documento" },
  { id: invoiceId, code: "invoice", label: "Factura" },
];
const authorized = (async (action: (token: string) => Promise<unknown>) =>
  await action("synthetic-token")) as never;
function renderExpedient(expedient = emptyExpedient) {
  jest
    .mocked(claims.listClaimExpedient)
    .mockResolvedValue({ expedient: expedient as never });
  return render(<ClaimExpedient claimId={claimId} authorized={authorized} />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthorized.mockImplementation((action) =>
    Promise.resolve(action("synthetic-token")),
  );
  jest
    .mocked(claims.listClaimExpedient)
    .mockResolvedValue({ expedient: emptyExpedient });
  jest
    .mocked(claims.uploadClaimExpedientFiles)
    .mockResolvedValue({ expedient: populatedExpedient });
  jest
    .mocked(claims.updateClaimExpedientDocument)
    .mockResolvedValue({ expedient: populatedExpedient as never });
  jest
    .mocked(claims.attachClaimDocument)
    .mockResolvedValue({ claim: {} as never });
  jest
    .mocked(claims.unlinkClaimExpedientDocument)
    .mockResolvedValue({ expedient: emptyExpedient as never });
  jest.mocked(insurance.listDocuments).mockResolvedValue({
    documents: [
      {
        id: "saved-pdf",
        classification: "personal_private",
        category: "personal_private",
        filename: "comprobante-guardado.pdf",
        mimeType: "application/pdf",
        sizeBytes: 128,
        sha256: "d".repeat(64),
        status: "ready",
        processingStatus: "ready",
        createdAt: "2026-12-02T00:00:00Z",
      },
    ],
  });
  jest
    .mocked(claims.reorderClaimExpedientDocuments)
    .mockResolvedValue({ expedient: populatedExpedient as never });
  jest
    .mocked(claims.previewClaimExpedient)
    .mockResolvedValue(new Blob(["%PDF-1.7 synthetic"]));
  jest
    .mocked(claims.generateClaimExpedient)
    .mockResolvedValue({ expedient: populatedExpedient as never });
  jest
    .mocked(claims.downloadClaimExpedient)
    .mockResolvedValue(new Blob(["%PDF-1.7 synthetic"]));
  jest
    .mocked(insurance.downloadDocument)
    .mockResolvedValue(new Blob(["image synthetic"]));
  jest.mocked(catalogs.listCatalog).mockResolvedValue({
    items: catalogItems.map((item) => ({
      ...item,
      catalogCode: "document_type",
      scope: "global",
      parentId: null,
      sortOrder: 0,
      isActive: true,
      value: null,
      source: null,
    })) as never,
  });
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: jest.fn(() => "blob:synthetic"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: jest.fn(),
  });
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  jest.spyOn(window, "confirm").mockReturnValue(true);
});

// Validaciones y errores del expediente documental de un trámite: qué archivos se aceptan, qué ve
// el asegurado cuando algo falla y que nunca se pierde el original. Datos sintéticos.
const mb = (megabytes: number) => megabytes * 1024 * 1024;
const fileOfSize = (name: string, type: string, bytes: number) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: bytes });
  return file;
};
const choose = async (...files: File[]) =>
  fireEvent.change(
    await screen.findByLabelText("Agregar archivos al expediente"),
    { target: { files } },
  );
const alertShows = async (text: RegExp | string) =>
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
const documentCard = (filename: string) =>
  screen.getByText(filename).closest("article") as HTMLElement;

describe("archivos que se aceptan al agregar", () => {
  test("no más de dos por carga, ni sumando los ya elegidos", async () => {
    renderExpedient();
    const pdf = (name: string) => fileOfSize(name, "application/pdf", 100);
    await choose(pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf"));
    await alertShows("Puede agregar hasta 2 archivos por carga");
    expect(screen.queryByText(/a\.pdf/)).toBeNull();
    await choose(pdf("a.pdf"), pdf("b.pdf"));
    await screen.findByText(/a\.pdf/);
    await choose(pdf("c.pdf"));
    await alertShows("Puede agregar hasta 2 archivos por carga");
    expect(screen.queryByText(/c\.pdf/)).toBeNull();
  });

  test("la carga conjunta no puede superar 30 MB", async () => {
    renderExpedient();
    await choose(
      fileOfSize("a.pdf", "application/pdf", mb(16)),
      fileOfSize("b.pdf", "application/pdf", mb(16)),
    );
    await alertShows("La carga conjunta no puede superar 30 MB.");
    expect(screen.queryByText(/a.pdf/)).toBeNull();
  });

  test("rechaza formatos no admitidos como HEIC", async () => {
    renderExpedient();
    await choose(fileOfSize("foto.heic", "image/heic", 100));
    await alertShows(
      "Use archivos PDF, JPG, JPEG o PNG. HEIC todavía no está habilitado.",
    );
    expect(screen.queryByText(/foto\.heic/)).toBeNull();
  });

  test("acepta por extensión un archivo sin tipo MIME", async () => {
    renderExpedient();
    await choose(fileOfSize("scan.JPG", "", 100));
    expect(await screen.findByText(/scan\.JPG/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("cada archivo debe pesar hasta 15 MB", async () => {
    renderExpedient();
    await choose(fileOfSize("grande.pdf", "application/pdf", mb(16)));
    await alertShows("Cada archivo debe pesar hasta 15 MB.");
    expect(screen.queryByText(/grande\.pdf/)).toBeNull();
  });
});

describe("vista previa y generación del expediente consolidado", () => {
  test("si la vista previa supera el tamaño máximo lo explica con texto propio", async () => {
    jest.mocked(claims.previewClaimExpedient).mockRejectedValue(
      new ApiError("http", "interno", {
        status: 422,
        code: "EXPEDIENT_TOO_LARGE",
      }),
    );
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      screen.getByRole("button", { name: "Previsualizar expediente" }),
    );
    await alertShows(
      "El PDF consolidado supera 15 MB. Retire o reduzca documentos.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent("interno");
  });

  test("si un documento no se puede procesar al generar, lo dice sin mostrar el error del servidor", async () => {
    jest.mocked(claims.generateClaimExpedient).mockRejectedValue(
      new ApiError("http", "interno", {
        status: 422,
        code: "INVALID_EXPEDIENT_SOURCE",
      }),
    );
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      screen.getByRole("button", { name: "Generar PDF consolidado" }),
    );
    await alertShows(
      "No se pudo procesar uno de los documentos seleccionados.",
    );
    expect(screen.queryByText(/Se generó una nueva versión/)).toBeNull();
  });

  test("un fallo desconocido usa el mensaje general de cada acción", async () => {
    jest.mocked(claims.previewClaimExpedient).mockRejectedValue(new Error("x"));
    jest
      .mocked(claims.generateClaimExpedient)
      .mockRejectedValue(new Error("x"));
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      screen.getByRole("button", { name: "Previsualizar expediente" }),
    );
    await alertShows("No pudimos preparar la vista previa.");
    fireEvent.click(
      screen.getByRole("button", { name: "Generar PDF consolidado" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No pudimos generar el expediente PDF.",
      ),
    );
  });
});

describe("acciones sobre un documento del trámite", () => {
  test("si no se puede abrir el original o el guardado, avisa", async () => {
    jest.mocked(insurance.downloadDocument).mockRejectedValue(new Error("x"));
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      within(documentCard("factura.pdf")).getByRole("button", {
        name: "Previsualizar",
      }),
    );
    await alertShows("No pudimos abrir el documento.");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Buscar documentos guardados",
      }),
    );
    const saved = await screen.findByRole("combobox", {
      name: "Documento guardado",
    });
    await within(saved).findByRole("option", {
      name: /comprobante-guardado\.pdf/,
    });
    fireEvent.change(saved, { target: { value: "saved-pdf" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Previsualizar documento guardado" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No pudimos abrir el documento guardado.",
      ),
    );
  });

  test("si cambiar la categoría falla, avisa y no confirma el cambio", async () => {
    jest
      .mocked(claims.updateClaimExpedientDocument)
      .mockRejectedValue(new Error("x"));
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.change(
      within(documentCard("factura.pdf")).getByLabelText("Categoría"),
      {
        target: { value: invoiceId },
      },
    );
    await alertShows("No pudimos actualizar el documento.");
    expect(screen.queryByText(/Se actualizó la composición/)).toBeNull();
  });

  test("desvincular pide confirmación: si la persona cancela no se llama al servicio", async () => {
    jest.spyOn(window, "confirm").mockReturnValue(false);
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      within(documentCard("factura.pdf")).getByRole("button", {
        name: "Desvincular (conservar original)",
      }),
    );
    expect(window.confirm).toHaveBeenCalled();
    expect(claims.unlinkClaimExpedientDocument).not.toHaveBeenCalled();
  });

  test("si desvincular falla, avisa y el documento sigue en el trámite", async () => {
    jest
      .mocked(claims.unlinkClaimExpedientDocument)
      .mockRejectedValue(new Error("x"));
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      within(documentCard("factura.pdf")).getByRole("button", {
        name: "Desvincular (conservar original)",
      }),
    );
    await alertShows("No pudimos desvincular el documento.");
    expect(screen.getByText("factura.pdf")).toBeInTheDocument();
  });

  test("sustituir exige un archivo admitido de hasta 15 MB", async () => {
    renderExpedient(populatedExpedient);
    await screen.findByText("factura.pdf");
    fireEvent.click(
      within(documentCard("factura.pdf")).getByRole("button", {
        name: "Sustituir",
      }),
    );
    fireEvent.change(screen.getByLabelText("Seleccionar documento sustituto"), {
      target: { files: [fileOfSize("nuevo.heic", "image/heic", 100)] },
    });
    await alertShows("Seleccione un PDF, JPG, JPEG o PNG de hasta 15 MB.");
    fireEvent.click(
      within(documentCard("factura.pdf")).getByRole("button", {
        name: "Sustituir",
      }),
    );
    fireEvent.change(screen.getByLabelText("Seleccionar documento sustituto"), {
      target: { files: [fileOfSize("nuevo.pdf", "application/pdf", mb(16))] },
    });
    await alertShows("Seleccione un PDF, JPG, JPEG o PNG de hasta 15 MB.");
  });
});
