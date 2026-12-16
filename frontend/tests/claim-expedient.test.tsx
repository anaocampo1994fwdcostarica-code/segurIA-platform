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

test("upload uses the API and retains PDF and PNG originals", async () => {
  const pdf = new File(["%PDF-1.7 synthetic"], "factura.pdf", {
    type: "application/pdf",
  });
  const png = new File([new Uint8Array([137, 80, 78, 71])], "recibo.png", {
    type: "image/png",
  });
  renderExpedient();
  fireEvent.change(
    await screen.findByLabelText("Agregar archivos al expediente"),
    { target: { files: [pdf, png] } },
  );
  await screen.findByText(/factura.pdf/);
  await waitFor(() =>
    expect(screen.getAllByLabelText("Categoría")[0]).toHaveValue(categoryId),
  );
  fireEvent.change(screen.getAllByLabelText("Categoría")[0]!, {
    target: { value: categoryId },
  });
  fireEvent.change(screen.getAllByLabelText("Categoría")[1]!, {
    target: { value: categoryId },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar originales" }));
  await waitFor(() =>
    expect(claims.uploadClaimExpedientFiles).toHaveBeenCalledWith(
      claimId,
      [pdf, png],
      [categoryId, categoryId],
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Los originales se guardaron en el expediente/),
  ).toBeInTheDocument();
});

test("allows linking an existing owned document without uploading a duplicate", async () => {
  renderExpedient();
  fireEvent.click(
    await screen.findByRole("button", { name: "Buscar documentos guardados" }),
  );
  const saved = await screen.findByRole("combobox", {
    name: "Documento guardado",
  });
  await waitFor(() =>
    expect(saved).toHaveDisplayValue("Seleccione un documento"),
  );
  expect(
    within(saved).getByRole("option", { name: /comprobante-guardado\.pdf/ }),
  ).toBeInTheDocument();
  fireEvent.change(saved, { target: { value: "saved-pdf" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Previsualizar documento guardado" }),
  );
  await waitFor(() =>
    expect(insurance.downloadDocument).toHaveBeenCalledWith(
      "saved-pdf",
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByRole("dialog", { name: "Vista previa del expediente" }),
  ).toBeInTheDocument();
  fireEvent.change(
    screen.getByRole("combobox", { name: "Categoría del documento guardado" }),
    { target: { value: categoryId } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Vincular al trámite" }));
  await waitFor(() =>
    expect(claims.attachClaimDocument).toHaveBeenCalledWith(
      claimId,
      "saved-pdf",
      categoryId,
    ),
  );
  expect(insurance.listDocuments).toHaveBeenCalled();
  expect(claims.uploadClaimExpedientFiles).not.toHaveBeenCalled();
});

test("unlinks a document from the claim while preserving the saved original", async () => {
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  fireEvent.click(
    within(card("factura.pdf")).getByRole("button", {
      name: "Desvincular (conservar original)",
    }),
  );
  await waitFor(() =>
    expect(claims.unlinkClaimExpedientDocument).toHaveBeenCalledWith(
      claimId,
      "doc-pdf",
      "synthetic-token",
    ),
  );
  expect(window.confirm).toHaveBeenCalled();
  expect(
    await screen.findByText(
      "El documento se desvinculó del trámite. El original permanece guardado.",
    ),
  ).toBeInTheDocument();
});

test("retry keeps pending files after an upload error", async () => {
  jest
    .mocked(claims.uploadClaimExpedientFiles)
    .mockRejectedValueOnce(new Error("offline"));
  const pdf = new File(["%PDF-1.7 synthetic"], "factura.pdf", {
    type: "application/pdf",
  });
  renderExpedient();
  fireEvent.change(
    await screen.findByLabelText("Agregar archivos al expediente"),
    { target: { files: [pdf] } },
  );
  fireEvent.change(screen.getByLabelText("Categoría"), {
    target: { value: categoryId },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar originales" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar los documentos.",
  );
  expect(screen.getByText(/factura.pdf/)).toBeInTheDocument();
});

test("updates category and order, and sends page rotation and exclusion in preview manifest", async () => {
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  await waitFor(() => expect(catalogs.listCatalog).toHaveBeenCalled());
  fireEvent.change(screen.getAllByLabelText("Categoría")[0]!, {
    target: { value: invoiceId },
  });
  await waitFor(() =>
    expect(claims.updateClaimExpedientDocument).toHaveBeenCalledWith(
      claimId,
      "doc-pdf",
      { documentTypeItemId: invoiceId },
      "synthetic-token",
    ),
  );
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "Mover documento abajo" })[0],
    ).toBeEnabled(),
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "Mover documento abajo" })[0]!,
  );
  await waitFor(() =>
    expect(claims.reorderClaimExpedientDocuments).toHaveBeenCalledWith(
      claimId,
      ["doc-png", "doc-pdf"],
      "synthetic-token",
    ),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Previsualizar expediente" }),
    ).toBeEnabled(),
  );
  const pdfCard = screen
    .getByText("factura.pdf")
    .closest("article") as HTMLElement;
  const first = within(pdfCard)
    .getAllByText(/Página/)[0]
    ?.closest(".claim-expedient__page") as HTMLElement;
  fireEvent.click(within(first).getByRole("button", { name: "Rotar" }));
  fireEvent.click(
    within(first).getByRole("button", { name: "Excluir página" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Previsualizar expediente" }),
  );
  await waitFor(() =>
    expect(claims.previewClaimExpedient).toHaveBeenCalledWith(
      claimId,
      expect.objectContaining({
        schemaVersion: 1,
        documents: expect.arrayContaining([
          expect.objectContaining({ documentId: "doc-png", position: 0 }),
          expect.objectContaining({
            documentId: "doc-pdf",
            position: 1,
            pages: expect.arrayContaining([
              expect.objectContaining({
                sourcePage: 1,
                rotation: 90,
                included: false,
              }),
            ]),
          }),
        ]),
      }),
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByRole("dialog", { name: "Vista previa del expediente" }),
  ).toBeInTheDocument();
});

test("confirms page exclusion and generates and downloads a version", async () => {
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  fireEvent.click(
    screen.getAllByRole("button", { name: "Excluir página" })[0]!,
  );
  expect(window.confirm).toHaveBeenCalled();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Generar PDF consolidado" }),
    ).toBeEnabled(),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Generar PDF consolidado" }),
  );
  await waitFor(() =>
    expect(claims.generateClaimExpedient).toHaveBeenCalledWith(
      claimId,
      expect.any(String),
      expect.objectContaining({ schemaVersion: 1 }),
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Se generó una nueva versión/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Descargar" }));
  await waitFor(() =>
    expect(claims.downloadClaimExpedient).toHaveBeenCalledWith(
      "generated-pdf",
      "synthetic-token",
    ),
  );
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
});

// Catálogo con «Factura» primero: así la categoría predeterminada («other») no coincide con
// la primera opción que el <select> pintaría por sí solo.
const lateCatalog = {
  items: [
    { id: invoiceId, code: "invoice", label: "Factura" },
    { id: categoryId, code: "other", label: "Otro documento" },
  ] as never,
};
const syntheticPdf = () =>
  new File(["%PDF-1.7 synthetic"], "factura.pdf", { type: "application/pdf" });
const choose = async (file: File) =>
  fireEvent.change(
    await screen.findByLabelText("Agregar archivos al expediente"),
    { target: { files: [file] } },
  );
const saveButton = () =>
  screen.getByRole("button", { name: "Guardar originales" });

test("un archivo elegido antes de cargar el catálogo recibe la categoría predeterminada", async () => {
  let resolveCatalog: (value: typeof lateCatalog) => void = () => {};
  jest.mocked(catalogs.listCatalog).mockReturnValue(
    new Promise((resolve) => {
      resolveCatalog = resolve;
    }),
  );
  renderExpedient();
  const file = syntheticPdf();
  await choose(file);
  // Sin catálogo todavía no hay categoría que enviar.
  expect(saveButton()).toBeDisabled();
  resolveCatalog(lateCatalog);
  await waitFor(() => expect(saveButton()).toBeEnabled());
  expect(screen.getByLabelText("Categoría")).toHaveValue(categoryId);
  fireEvent.click(saveButton());
  await waitFor(() =>
    expect(claims.uploadClaimExpedientFiles).toHaveBeenCalledWith(
      claimId,
      [file],
      [categoryId],
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Los originales se guardaron en el expediente/),
  ).toBeInTheDocument();
});

test("si el catálogo falla lo explica, permite reintentar y conserva el archivo elegido", async () => {
  jest
    .mocked(catalogs.listCatalog)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(lateCatalog);
  renderExpedient();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar las categorías documentales.",
  );
  const file = syntheticPdf();
  await choose(file);
  expect(saveButton()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(saveButton()).toBeEnabled());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(catalogs.listCatalog).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/factura.pdf/)).toBeInTheDocument();
  fireEvent.click(saveButton());
  await waitFor(() =>
    expect(claims.uploadClaimExpedientFiles).toHaveBeenCalledWith(
      claimId,
      [file],
      [categoryId],
      "synthetic-token",
    ),
  );
  expect(
    await screen.findByText(/Los originales se guardaron en el expediente/),
  ).toBeInTheDocument();
});

// Estado reconstruido al recargar: manda el servidor; la última versión solo aporta las páginas.
type PageState = claims.ExpedientPage;
const page = (
  sourcePage: number,
  position: number,
  included = true,
): PageState => ({ sourcePage, position, included, rotation: 0 });
const savedVersion = (
  documents: Array<{ documentId: string; pages: PageState[] }>,
) => ({
  ...version,
  manifest: {
    schemaVersion: 1 as const,
    pageCount: 3,
    documents: documents.map((item, position) => ({ ...item, position })),
  },
});
const allIncluded = savedVersion([
  { documentId: "doc-pdf", pages: [page(1, 0), page(2, 1)] },
  { documentId: "doc-png", pages: [page(1, 0)] },
]);
const pdfExcluded = savedVersion([
  { documentId: "doc-pdf", pages: [page(1, 0, false), page(2, 1, false)] },
  { documentId: "doc-png", pages: [page(1, 0)] },
]);
const stored = (documents: Array<typeof pdfDocument>, latest: typeof version) =>
  ({ ...emptyExpedient, documents, versions: [latest] }) as never;

const card = (filename: string) =>
  screen.getByText(filename).closest("article") as HTMLElement;
const documentOrderShown = () =>
  screen
    .getAllByRole("article")
    .map((item) => item.querySelector("strong")?.textContent);
async function previewedManifest() {
  fireEvent.click(
    screen.getByRole("button", { name: "Previsualizar expediente" }),
  );
  await screen.findByRole("dialog", { name: "Vista previa del expediente" });
  return jest.mocked(claims.previewClaimExpedient).mock.lastCall![1];
}
const includedFlags = (
  manifest: claims.ExpedientManifest,
  documentId: string,
) =>
  manifest.documents
    .find((item) => item.documentId === documentId)!
    .pages.map((item) => item.included);

test("un documento retirado no vuelve a entrar aunque la última versión lo incluyera", async () => {
  renderExpedient(
    stored([{ ...pdfDocument, included: false }, imageDocument], allIncluded),
  );
  await screen.findByText("factura.pdf");
  const manifest = await previewedManifest();
  expect(includedFlags(manifest, "doc-pdf")).toEqual([false, false]);
  expect(includedFlags(manifest, "doc-png")).toEqual([true]);
});

test("el orden de documentos guardado en el servidor prevalece sobre el de la versión", async () => {
  renderExpedient(stored([imageDocument, pdfDocument], allIncluded));
  await screen.findByText("factura.pdf");
  expect(documentOrderShown()).toEqual(["recibo.png", "factura.pdf"]);
  const manifest = await previewedManifest();
  expect(manifest.documents.map((item) => item.documentId)).toEqual([
    "doc-png",
    "doc-pdf",
  ]);
});

test("si no se puede guardar el orden, vuelve a mostrar el del servidor", async () => {
  jest
    .mocked(claims.reorderClaimExpedientDocuments)
    .mockRejectedValue(new Error("offline"));
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "Mover documento abajo" })[0],
    ).toBeEnabled(),
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "Mover documento abajo" })[0]!,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar el orden.",
  );
  await waitFor(() => {
    expect(documentOrderShown()).toEqual(["factura.pdf", "recibo.png"]);
    expect(claims.reorderClaimExpedientDocuments).toHaveBeenCalledWith(
      claimId,
      ["doc-png", "doc-pdf"],
      "synthetic-token",
    );
    expect(claims.listClaimExpedient).toHaveBeenCalledTimes(2);
  });
});

test("las páginas se muestran y se reordenan según la posición guardada", async () => {
  renderExpedient(
    stored(
      [pdfDocument],
      savedVersion([
        { documentId: "doc-pdf", pages: [page(1, 1), page(2, 0)] },
      ]),
    ),
  );
  await screen.findByText("factura.pdf");
  const shown = () =>
    within(card("factura.pdf"))
      .getAllByText(/^Página \d/)
      .map((item) => item.textContent?.slice(0, 8));
  expect(shown()).toEqual(["Página 2", "Página 1"]);
  fireEvent.click(screen.getByRole("button", { name: "Mover página 2 abajo" }));
  expect(shown()).toEqual(["Página 1", "Página 2"]);
});

test("un documento retirado se puede volver a incluir después de recargar", async () => {
  jest.mocked(claims.updateClaimExpedientDocument).mockResolvedValue({
    expedient: stored([pdfDocument, imageDocument], pdfExcluded),
  });
  renderExpedient(
    stored([{ ...pdfDocument, included: false }, imageDocument], pdfExcluded),
  );
  await screen.findByText("factura.pdf");
  fireEvent.click(
    within(card("factura.pdf")).getByRole("button", {
      name: "Incluir en PDF",
    }),
  );
  expect(
    await screen.findByText(/Se actualizó la composición/),
  ).toBeInTheDocument();
  expect(claims.updateClaimExpedientDocument).toHaveBeenCalledWith(
    claimId,
    "doc-pdf",
    { includedInExpedient: true },
    "synthetic-token",
  );
  expect(includedFlags(await previewedManifest(), "doc-pdf")).toEqual([
    true,
    true,
  ]);
});

// Restaurado pero sin generar otra versión: el servidor ya lo incluye y la última versión aún
// tiene sus páginas fuera. No se reincluyen solas; la tarjeta ofrece hacerlo con un clic.
test("con todas las páginas fuera, la tarjeta ofrece incluir el documento y no retirarlo", async () => {
  renderExpedient(stored([pdfDocument, imageDocument], pdfExcluded));
  await screen.findByText("factura.pdf");
  const pdf = within(card("factura.pdf"));
  expect(pdf.queryByRole("button", { name: "Retirar del PDF" })).toBeNull();
  fireEvent.click(pdf.getByRole("button", { name: "Incluir en PDF" }));
  await waitFor(() =>
    expect(claims.updateClaimExpedientDocument).toHaveBeenCalledWith(
      claimId,
      "doc-pdf",
      { includedInExpedient: true },
      "synthetic-token",
    ),
  );
  expect(
    await pdf.findByRole("button", { name: "Retirar del PDF" }),
  ).toBeInTheDocument();
});

test("la clave de generación se reutiliza solo si la composición no cambió", async () => {
  jest
    .mocked(claims.generateClaimExpedient)
    .mockRejectedValue(new Error("timeout"));
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  const generate = async (attempts: number) => {
    const button = screen.getByRole("button", {
      name: "Generar PDF consolidado",
    });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(claims.generateClaimExpedient).toHaveBeenCalledTimes(attempts),
    );
    await waitFor(() => expect(button).toBeEnabled());
  };
  await generate(1);
  await generate(2);
  fireEvent.click(
    within(card("recibo.png")).getByRole("button", { name: "Rotar" }),
  );
  await generate(3);
  const [first, retry, changed] = jest
    .mocked(claims.generateClaimExpedient)
    .mock.calls.map(([, key]) => key);
  expect(retry).toBe(first);
  expect(changed).not.toBe(first);
});

test.each([
  [
    "EXPEDIENT_TOO_LARGE",
    "El PDF consolidado supera 15 MB. Retire o reduzca documentos.",
  ],
  [
    "INVALID_EXPEDIENT_SOURCE",
    "No se pudo procesar uno de los documentos seleccionados.",
  ],
])("explica %s en la vista previa y al generar", async (code, message) => {
  // El texto del servidor nunca se muestra: el mensaje es propio de la interfaz.
  const failure = new ApiError("http", "texto del servidor", {
    status: 400,
    code,
  });
  jest.mocked(claims.previewClaimExpedient).mockRejectedValue(failure);
  jest.mocked(claims.generateClaimExpedient).mockRejectedValue(failure);
  renderExpedient(populatedExpedient);
  await screen.findByText("factura.pdf");
  for (const [name, request] of [
    ["Previsualizar expediente", claims.previewClaimExpedient],
    ["Generar PDF consolidado", claims.generateClaimExpedient],
  ] as const) {
    const button = screen.getByRole("button", { name });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/texto del servidor/)).toBeNull();
  }
});
