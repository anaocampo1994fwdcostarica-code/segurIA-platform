// Biblioteca «Mis documentos» del asegurado y regresión de la vista institucional.
// Los servicios y PDF.js están simulados; los datos son sintéticos.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import { openPdf } from "../src/components/pdf/pdfEngine";
import { ApiError } from "../src/services/api";
import * as claimsApi from "../src/services/claimsService";
import * as lib from "../src/services/documentLibraryService";
import * as insurance from "../src/services/insuranceService";
import type { LibraryDocument } from "../src/types/documentLibrary";
import { createFakeSession, pdfBlob } from "./helpers/pdfEngineMock";

const mockAuth: {
  authorized: jest.Mock;
  user: { role: string };
} = {
  authorized: jest.fn(),
  user: { role: "insured" },
};
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/documentLibraryService");
jest.mock("../src/services/claimsService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/insightsService");
jest.mock("../src/components/pdf/pdfEngine", () => ({
  openPdf: jest.fn(async () =>
    jest.requireActual("./helpers/pdfEngineMock").createFakeSession(2),
  ),
  PdfEngineError: class PdfEngineError extends Error {},
}));
jest.mock("../src/components/claims/ClaimExpedient", () => ({
  __esModule: true,
  default: ({ claimId }: { claimId: string }) => (
    <div>Editor documental de {claimId}</div>
  ),
}));

const claim = (id: string, ref: string, label: string) =>
  ({
    id,
    title: label,
    careLabel: label,
    trackingNumber: ref,
    externalReference: null,
  }) as claimsApi.ClaimTracking;
const claimA = claim("claim-1", "RE-2026-0001", "Psicología");
const claimB = claim("claim-2", "RE-2026-0002", "Odontología");

const makeDoc = (
  id: string,
  overrides: Partial<LibraryDocument> = {},
): LibraryDocument => ({
  id,
  displayName: null,
  docCategory: null,
  filename: `${id}.pdf`,
  mimeType: "application/pdf",
  sizeBytes: 1_258_291,
  pageCount: 2,
  status: "ready",
  sha256: "a".repeat(64),
  createdAt: "2026-12-01T10:00:00.000Z",
  isConsolidated: false,
  claims: [],
  ...overrides,
});
const invoice = makeDoc("doc-a", {
  displayName: "Factura clínica",
  docCategory: "factura",
  claims: [
    {
      id: "claim-1",
      reference: "RE-2026-0001",
      careLabel: "Psicología",
      statusLabel: "Borrador",
    },
  ],
});
const report = makeDoc("doc-b", {
  displayName: "Informe médico",
  docCategory: "informe",
});
const photo = makeDoc("doc-c", {
  displayName: "Foto receta",
  mimeType: "image/png",
  filename: "receta.png",
  pageCount: null,
  docCategory: "receta",
});

let click: jest.SpyInstance;
beforeEach(() => {
  jest.resetAllMocks();
  mockAuth.user = { role: "insured" };
  jest.mocked(openPdf).mockImplementation(async () => createFakeSession(2));
  mockAuth.authorized.mockImplementation((operation: (t: string) => unknown) =>
    Promise.resolve(operation("synthetic-token")),
  );
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: jest.fn(() => "blob:synthetic"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: jest.fn(),
  });
  click = jest
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  jest
    .mocked(lib.listLibraryDocuments)
    .mockResolvedValue({ documents: [invoice, report, photo], total: 3 });
  jest
    .mocked(claimsApi.listClaims)
    .mockResolvedValue({ claims: [claimA, claimB] });
  jest.mocked(claimsApi.getClaim).mockResolvedValue({ claim: claimA } as never);
  jest
    .mocked(insurance.downloadDocument)
    .mockImplementation(async () => pdfBlob());
});
afterEach(() => click.mockRestore());

const renderLibrary = (path = "/asegurado/documentos") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <DocumentsPage />
    </MemoryRouter>,
  );

const select = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(
    await screen.findByRole("checkbox", { name: `Seleccionar ${name}` }),
  );

describe("estados de la lista", () => {
  test("muestra el estado vacío con la invitación a cargar", async () => {
    jest
      .mocked(lib.listLibraryDocuments)
      .mockResolvedValue({ documents: [], total: 0 });
    renderLibrary();
    expect(
      await screen.findByText(
        "Aún no hay documentos. Cargue su primer archivo.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Mis documentos" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Máximo 15 MB por archivo/)).toBeInTheDocument();
    expect(screen.getByText("Organización del expediente")).toBeInTheDocument();
    expect(screen.getByText("Asócielo a su reembolso")).toBeInTheDocument();
  });

  test("error con reintento y nunca una lista vacía", async () => {
    jest
      .mocked(lib.listLibraryDocuments)
      .mockRejectedValueOnce(new ApiError("network", "x"))
      .mockResolvedValue({ documents: [invoice], total: 1 });
    renderLibrary();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /No pudimos conectar/,
    );
    expect(screen.queryByText(/Aún no hay documentos/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Factura clínica")).toBeInTheDocument();
  });

  test("404 del servidor desactualizado muestra el aviso de reinicio", async () => {
    jest
      .mocked(lib.listLibraryDocuments)
      .mockRejectedValue(new ApiError("http", "x", { status: 404 }));
    renderLibrary();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El servidor aún no tiene esta función; reinícielo.",
    );
  });
});

describe("lista, agrupación y filtros", () => {
  test("agrupa por trámite con grupo «Sin trámite», contadores y plegado", async () => {
    const user = userEvent.setup();
    renderLibrary();
    const group = await screen.findByRole("button", {
      name: /^RE-2026-0001 – Psicología/,
    });
    expect(group).toHaveTextContent("1 documento");
    const none = screen.getByRole("button", { name: /^Sin trámite/ });
    expect(none).toHaveTextContent("2 documentos");
    expect(
      screen.getAllByText(/PDF · 2 páginas · 1,2 MB/, { selector: "span" })
        .length,
    ).toBeGreaterThan(0);
    await user.click(none);
    expect(none).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("button", { name: "Abrir Informe médico" }),
    ).toBeNull();
    await user.click(none);
    expect(
      screen.getByRole("button", { name: "Abrir Informe médico" }),
    ).toBeInTheDocument();
  });

  test("agrupa por categoría", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await screen.findByText("Factura clínica");
    await user.selectOptions(screen.getByLabelText("Agrupar por"), "category");
    expect(
      screen.getByRole("button", { name: /^Factura/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Receta/ })).toBeInTheDocument();
  });

  test("buscador y filtros consultan al servidor", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await screen.findByText("Factura clínica");
    await user.type(screen.getByLabelText("Buscar por nombre"), "fact");
    await waitFor(() =>
      expect(lib.listLibraryDocuments).toHaveBeenLastCalledWith(
        "synthetic-token",
        expect.objectContaining({ q: "fact" }),
      ),
    );
    await user.selectOptions(screen.getByLabelText("Categoría"), "factura");
    await user.selectOptions(screen.getByLabelText("Trámite"), "claim-2");
    await waitFor(() =>
      expect(lib.listLibraryDocuments).toHaveBeenLastCalledWith(
        "synthetic-token",
        expect.objectContaining({
          q: "fact",
          category: "factura",
          claimId: "claim-2",
        }),
      ),
    );
  });
});

describe("selección y edición de páginas", () => {
  test("cuenta documentos y solo las páginas incluidas", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await select(user, "Factura clínica");
    await select(user, "Informe médico");
    const bar = screen.getByRole("region", {
      name: "Acciones sobre los documentos seleccionados",
    });
    await waitFor(() =>
      expect(bar).toHaveTextContent(
        "2 documentos seleccionados · Total: 4 páginas",
      ),
    );
    await user.click(
      await screen.findByRole("checkbox", {
        name: "Incluir página 2 de Factura clínica",
      }),
    );
    expect(bar).toHaveTextContent("Total: 3 páginas");
    // Deseleccionar conserva las ediciones mientras la pantalla siga abierta.
    await select(user, "Factura clínica");
    expect(bar).toHaveTextContent(
      "1 documento seleccionado · Total: 2 páginas",
    );
    await select(user, "Factura clínica");
    await waitFor(() => expect(bar).toHaveTextContent("Total: 3 páginas"));
  });

  test("rotar, excluir y reordenar actualizan el manifiesto enviado al unificar", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.consolidateLibraryDocuments).mockResolvedValue({
      document: makeDoc("doc-new", {
        displayName: "Expediente",
        isConsolidated: true,
        docCategory: "consolidado",
        pageCount: 1,
      }),
    });
    renderLibrary();
    await select(user, "Factura clínica");
    await user.click(
      await screen.findByRole("button", {
        name: "Girar página 1 de Factura clínica a la derecha",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Bajar página 1 de Factura clínica" }),
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: "Incluir página 2 de Factura clínica",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Unificar en un solo PDF" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Unificar en un solo PDF",
    });
    await user.type(
      within(dialog).getByLabelText(/Nombre del PDF unificado/),
      "Expediente",
    );
    await user.click(within(dialog).getByRole("button", { name: "Unificar" }));
    await waitFor(() =>
      expect(lib.consolidateLibraryDocuments).toHaveBeenCalled(),
    );
    const [input, token] = jest.mocked(lib.consolidateLibraryDocuments).mock
      .calls[0];
    expect(token).toBe("synthetic-token");
    expect(input.generationKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(input.name).toBe("Expediente");
    expect(input.manifest).toEqual({
      schemaVersion: 1,
      documents: [
        {
          documentId: "doc-a",
          position: 0,
          pages: [
            { sourcePage: 2, position: 0, included: false, rotation: 0 },
            { sourcePage: 1, position: 1, included: true, rotation: 90 },
          ],
        },
      ],
    });
    // El resultado se muestra y se agrega a la lista.
    expect(await screen.findByText("PDF unificado listo")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Abrir Expediente" }),
    ).toBeInTheDocument();
  });

  test("las imágenes cuentan como una página y la vista previa navega", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await select(user, "Foto receta");
    const bar = screen.getByRole("region", {
      name: "Acciones sobre los documentos seleccionados",
    });
    await waitFor(() => expect(bar).toHaveTextContent("Total: 1 página"));
    await select(user, "Factura clínica");
    await user.click(
      await screen.findByRole("button", {
        name: "Ver página 2 de Factura clínica en grande",
      }),
    );
    expect(await screen.findByText(/Página 2 de 2/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Anterior" }));
    expect(screen.getByText(/Página 1 de 2/)).toBeInTheDocument();
  });

  test("el orden entre documentos se cambia con los botones mover", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.consolidateLibraryDocuments).mockResolvedValue({
      document: makeDoc("doc-new", { isConsolidated: true }),
    });
    renderLibrary();
    await select(user, "Factura clínica");
    await select(user, "Informe médico");
    await user.click(
      await screen.findByRole("button", { name: "Mover Informe médico antes" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Unificar en un solo PDF" }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Unificar",
      }),
    );
    await waitFor(() =>
      expect(lib.consolidateLibraryDocuments).toHaveBeenCalled(),
    );
    const manifest = jest.mocked(lib.consolidateLibraryDocuments).mock
      .calls[0][0].manifest;
    expect(manifest.documents.map((d) => [d.documentId, d.position])).toEqual([
      ["doc-b", 0],
      ["doc-a", 1],
    ]);
  });

  test("descargar el consolidado unifica si aún no hay y descarga el resultado", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.consolidateLibraryDocuments).mockResolvedValue({
      document: makeDoc("doc-new", {
        displayName: "Unido",
        isConsolidated: true,
      }),
    });
    renderLibrary();
    await select(user, "Factura clínica");
    await screen.findByRole("checkbox", {
      name: "Incluir página 1 de Factura clínica",
    });
    await user.click(
      screen.getByRole("button", { name: "Descargar PDF consolidado" }),
    );
    await waitFor(() =>
      expect(insurance.downloadDocument).toHaveBeenCalledWith(
        "doc-new",
        "synthetic-token",
      ),
    );
    expect(click).toHaveBeenCalled();
    expect(lib.consolidateLibraryDocuments).toHaveBeenCalledTimes(1);
    // Con el mismo manifiesto no vuelve a unificar.
    await user.click(
      screen.getByRole("button", { name: "Descargar PDF consolidado" }),
    );
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2));
    expect(lib.consolidateLibraryDocuments).toHaveBeenCalledTimes(1);
  });
});

describe("acciones de documento", () => {
  test("asociar a un reembolso desde la barra refleja el vínculo", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.associateLibraryDocument).mockResolvedValue({
      document: {
        ...report,
        claims: [
          {
            id: "claim-2",
            reference: "RE-2026-0002",
            careLabel: "Odontología",
            statusLabel: "Borrador",
          },
        ],
      },
    });
    renderLibrary();
    await select(user, "Informe médico");
    await user.click(
      screen.getByRole("button", { name: "Asociar a un reembolso existente" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Asociar a un reembolso",
    });
    await user.selectOptions(
      within(dialog).getByLabelText("Reembolso"),
      "claim-2",
    );
    await user.click(within(dialog).getByRole("button", { name: "Asociar" }));
    await waitFor(() =>
      expect(lib.associateLibraryDocument).toHaveBeenCalledWith(
        "doc-b",
        { claimId: "claim-2" },
        "synthetic-token",
      ),
    );
    expect(
      await screen.findByText(/Se asoció «Informe médico»/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^RE-2026-0002 – Odontología/ }),
    ).toHaveTextContent("1 documento");
  });

  test("eliminar muestra el mensaje del servidor si el documento está en uso (409)", async () => {
    const user = userEvent.setup();
    jest
      .mocked(lib.deleteLibraryDocument)
      .mockRejectedValue(
        new ApiError("http", "x", { status: 409, code: "DOCUMENT_IN_USE" }),
      );
    renderLibrary();
    await user.click(
      await screen.findByRole("button", { name: "Acciones de Informe médico" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Eliminar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Eliminar documento",
    });
    await user.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /en uso en un reembolso/,
    );
    expect(
      screen.getByRole("button", { name: "Abrir Informe médico" }),
    ).toBeInTheDocument();
  });

  test("eliminar con éxito quita el documento", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.deleteLibraryDocument).mockResolvedValue({ deleted: true });
    renderLibrary();
    await user.click(
      await screen.findByRole("button", { name: "Acciones de Informe médico" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Eliminar" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Abrir Informe médico" }),
      ).toBeNull(),
    );
    expect(lib.deleteLibraryDocument).toHaveBeenCalledWith(
      "doc-b",
      "synthetic-token",
    );
  });

  test("renombrar y cambiar categoría envían PATCH", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.updateLibraryDocument).mockResolvedValue({
      document: { ...report, displayName: "Nuevo nombre" },
    });
    renderLibrary();
    await user.click(
      await screen.findByRole("button", { name: "Acciones de Informe médico" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Renombrar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Renombrar documento",
    });
    const field = within(dialog).getByLabelText("Nombre visible");
    await user.clear(field);
    await user.type(field, "Nuevo nombre");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar nombre" }),
    );
    await waitFor(() =>
      expect(lib.updateLibraryDocument).toHaveBeenCalledWith(
        "doc-b",
        { displayName: "Nuevo nombre" },
        "synthetic-token",
      ),
    );
    expect(
      await screen.findByRole("button", { name: "Abrir Nuevo nombre" }),
    ).toBeInTheDocument();
  });

  test("el menú se cierra con Escape y devuelve el foco", async () => {
    const user = userEvent.setup();
    renderLibrary();
    const button = await screen.findByRole("button", {
      name: "Acciones de Informe médico",
    });
    await user.click(button);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")[0]).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });
});

describe("carga de archivos", () => {
  test("sube en secuencia, confirma el nombre y aísla el error de un archivo", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const order: string[] = [];
    let release!: () => void;
    jest.mocked(lib.uploadLibraryDocument).mockImplementation(async (file) => {
      order.push(file.name);
      if (file.name === "uno.pdf") {
        await new Promise<void>((resolve) => (release = resolve));
        return { document: makeDoc("n1", { displayName: "Mi factura" }) };
      }
      if (file.name === "dos.pdf")
        throw new ApiError("http", "x", {
          status: 400,
          code: "INVALID_PDF_CONTENT",
        });
      return { document: makeDoc("n3"), duplicateOf: "doc-a" };
    });
    renderLibrary();
    await screen.findByText("Factura clínica");
    const huge = new File(["x"], "enorme.pdf", { type: "application/pdf" });
    Object.defineProperty(huge, "size", { value: 16 * 1024 * 1024 });
    await user.upload(screen.getByLabelText("Seleccionar archivos"), [
      new File(["a"], "uno.pdf", { type: "application/pdf" }),
      new File(["b"], "dos.pdf", { type: "application/pdf" }),
      new File(["c"], "tres.png", { type: "image/png" }),
      new File(["d"], "virus.exe", { type: "application/x-msdownload" }),
      huge,
    ]);
    // Los inválidos se rechazan en el cliente, sin bloquear a los demás.
    expect(screen.getByText(/Formato no permitido/)).toBeInTheDocument();
    expect(screen.getByText(/supera el máximo de 15 MB/)).toBeInTheDocument();
    const names = screen.getAllByLabelText("Nombre visible");
    expect(names[0]).toHaveValue("uno");
    await user.clear(names[0]);
    await user.type(names[0], "Mi factura");
    await user.click(
      screen.getByRole("button", {
        name: /Confirmar nombres y subir 3 archivos/,
      }),
    );
    await waitFor(() => expect(order).toEqual(["uno.pdf"]));
    expect(lib.uploadLibraryDocument).toHaveBeenCalledWith(
      expect.any(File),
      { displayName: "Mi factura" },
      "synthetic-token",
    );
    release();
    await waitFor(() =>
      expect(order).toEqual(["uno.pdf", "dos.pdf", "tres.png"]),
    );
    expect(await screen.findByText(/El PDF está dañado/)).toBeInTheDocument();
    expect(
      await screen.findByText(/se cargó otra copia/),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Cargado").length).toBe(2);
  });
});

describe("con ?reembolso", () => {
  test("muestra el enlace de regreso, las pestañas y «Agregar a este reembolso»", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.associateLibraryDocument).mockResolvedValue({
      document: { ...report, claims: invoice.claims },
    });
    renderLibrary("/asegurado/documentos?reembolso=claim-1");
    expect(
      await screen.findByRole("link", {
        name: "Volver al reembolso: RE-2026-0001 – Psicología",
      }),
    ).toHaveAttribute("href", "/asegurado/reembolsos?reembolso=claim-1");
    expect(
      await screen.findByText("Editor documental de claim-1"),
    ).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Mis documentos" }));
    await user.click(
      await screen.findByRole("button", {
        name: "Agregar Informe médico a este reembolso",
      }),
    );
    await waitFor(() =>
      expect(lib.associateLibraryDocument).toHaveBeenCalledWith(
        "doc-b",
        { claimId: "claim-1" },
        "synthetic-token",
      ),
    );
    expect(
      screen.getAllByText("En este reembolso", { selector: "span" }),
    ).toHaveLength(2);
  });

  test("un reembolso inexistente muestra el aviso y la biblioteca sin filtro", async () => {
    jest
      .mocked(claimsApi.getClaim)
      .mockRejectedValue(new ApiError("http", "x", { status: 404 }));
    renderLibrary("/asegurado/documentos?reembolso=otro");
    expect(
      await screen.findByText(/No encontramos ese reembolso/),
    ).toBeInTheDocument();
    expect(await screen.findByText("Factura clínica")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(lib.listLibraryDocuments).toHaveBeenCalledWith(
      "synthetic-token",
      expect.not.objectContaining({ claimId: "otro" }),
    );
  });
});

describe("vista institucional (regresión)", () => {
  test("insurer_manager conserva su pantalla y no ejecuta la biblioteca personal", async () => {
    mockAuth.user = { role: "insurer_manager" };
    jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
    renderLibrary("/aseguradora/documentos");
    expect(
      await screen.findByRole("heading", {
        name: "Documentos institucionales",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No puede consultar documentos privados de asegurados/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Agregar documento institucional" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("PDF institucional")).toBeInTheDocument();
    expect(
      await screen.findByText("Aún no hay documentos."),
    ).toBeInTheDocument();
    expect(lib.listLibraryDocuments).not.toHaveBeenCalled();
    expect(claimsApi.listClaims).not.toHaveBeenCalled();
    expect(screen.queryByText("Cargar documentos")).toBeNull();
  });
});
