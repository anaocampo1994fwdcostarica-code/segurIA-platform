// Biblioteca «Mis documentos» del asegurado y regresión de la vista institucional.
// Los servicios y PDF.js están simulados; los datos son sintéticos.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import { openPdf } from "../src/components/pdf/pdfEngine";
import { ApiError } from "../src/services/api";
import * as assistance from "../src/services/assistanceService";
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
jest.mock("../src/services/assistanceService");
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
  versionNumber: null,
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
    const steps = within(
      screen.getByRole("region", { name: "Organización del expediente" }),
    ).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent?.replace(/^\d/, ""))).toEqual([
      "Cargue sus documentos",
      "Seleccione y ordene las páginas",
      "Unifíquelos en un solo PDF",
      "Descargue su PDF o prepare un correo",
      "Si lo desea, asócielo a un reembolso",
    ]);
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
      name: "Resumen de la selección",
    });
    await waitFor(() =>
      expect(bar).toHaveTextContent("2 seleccionados · Total: 4 páginas"),
    );
    await user.click(
      await screen.findByRole("checkbox", {
        name: "Incluir página 2 de Factura clínica",
      }),
    );
    expect(bar).toHaveTextContent("Total: 3 páginas");
    // Deseleccionar conserva las ediciones mientras la pantalla siga abierta.
    await select(user, "Factura clínica");
    expect(bar).toHaveTextContent("1 seleccionado · Total: 2 páginas");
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
    await user.type(screen.getByLabelText("Nombre del PDF"), "Expediente");
    await user.click(
      screen.getByRole("button", { name: "Unificar en un solo PDF" }),
    );
    await waitFor(() =>
      expect(lib.consolidateLibraryDocuments).toHaveBeenCalled(),
    );
    const [input, token] = jest.mocked(lib.consolidateLibraryDocuments).mock
      .calls[0];
    expect(token).toBe("synthetic-token");
    expect(input.generationKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(input.name).toBe("Expediente.pdf");
    expect(input).not.toHaveProperty("replacesDocumentId");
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
    expect(
      await screen.findByRole("heading", { name: "Su PDF está listo" }),
    ).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Abrir Expediente" }),
    ).toBeInTheDocument();
  });

  test("las imágenes cuentan como una página y la vista previa navega", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await select(user, "Foto receta");
    const bar = screen.getByRole("region", {
      name: "Resumen de la selección",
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
      await screen.findByRole("button", { name: "Subir Informe médico" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Unificar en un solo PDF" }),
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
});

describe("acciones de documento", () => {
  test("asociar a un reembolso desde el menú refleja el vínculo", async () => {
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
    await user.click(
      await screen.findByRole("button", { name: "Acciones de Informe médico" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Asociar a un reembolso" }),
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

describe("preparar mi documentación sin reembolsos", () => {
  type User = ReturnType<typeof userEvent.setup>;
  const unified = (overrides: Partial<LibraryDocument> = {}) =>
    makeDoc("doc-new", {
      displayName: "Documentacion_reembolso.pdf",
      filename: "Documentacion_reembolso.pdf",
      isConsolidated: true,
      docCategory: "consolidado",
      versionNumber: 1,
      ...overrides,
    });
  const provider = (
    organizationId: string,
    organizationName: string,
    role: string,
    email: string,
  ) =>
    ({
      id: `p-${organizationId}`,
      organizationId,
      organizationName,
      name: `Atención ${organizationName}`,
      contacts: [{ id: email, name: "Contacto", role, phone: null, email }],
    }) as unknown as assistance.AssistanceProvider;

  beforeEach(() => {
    jest.mocked(claimsApi.listClaims).mockResolvedValue({ claims: [] });
    jest.mocked(lib.listLibraryDocuments).mockResolvedValue({
      documents: [report, photo],
      total: 2,
    });
    jest
      .mocked(lib.consolidateLibraryDocuments)
      .mockResolvedValue({ document: unified() });
    jest.mocked(assistance.getProviders).mockResolvedValue({ providers: [] });
  });

  async function unify(user: User) {
    await select(user, "Informe médico");
    await user.click(
      await screen.findByRole("button", { name: "Unificar en un solo PDF" }),
    );
    await screen.findByRole("heading", { name: "Su PDF está listo" });
  }
  const actions = () =>
    within(screen.getByRole("group", { name: "Acciones del PDF" }));

  test("arma, previsualiza y descarga con el nombre por defecto y los cuatro botones en orden", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await select(user, "Informe médico");
    const panel = within(
      screen.getByRole("region", { name: "Preparar mi documentación" }),
    );
    expect(panel.getByRole("status")).toHaveTextContent(
      "1 documento seleccionado · Revise el orden de los documentos antes de unificarlos.",
    );
    expect(panel.getByText("PDF · 1,2 MB")).toBeInTheDocument();
    expect(panel.getByLabelText("Nombre del PDF")).toHaveAttribute(
      "placeholder",
      "Reembolso_psicologia.pdf",
    );
    await user.click(
      panel.getByRole("button", { name: "Unificar en un solo PDF" }),
    );
    await screen.findByRole("heading", { name: "Su PDF está listo" });
    expect(
      jest.mocked(lib.consolidateLibraryDocuments).mock.calls[0][0].name,
    ).toBe("Documentacion_reembolso.pdf");
    expect(
      actions()
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "Previsualizar PDF",
      "Descargar PDF",
      "Enviar por correo",
      "Asociar a un reembolso (opcional)",
    ]);

    await user.click(
      actions().getByRole("button", { name: "Previsualizar PDF" }),
    );
    const viewer = await screen.findByRole("dialog", {
      name: "Documentacion_reembolso.pdf",
    });
    await waitFor(() =>
      expect(insurance.downloadDocument).toHaveBeenCalledWith(
        "doc-new",
        "synthetic-token",
      ),
    );
    expect(click).not.toHaveBeenCalled();
    await user.click(
      within(viewer).getByRole("button", { name: "Cerrar vista" }),
    );

    await user.click(actions().getByRole("button", { name: "Descargar PDF" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe(
      "Documentacion_reembolso.pdf",
    );
    expect(lib.associateLibraryDocument).not.toHaveBeenCalled();
  });

  test("asociar es opcional y lo explica cuando no hay reembolsos", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await unify(user);
    await user.click(
      actions().getByRole("button", {
        name: "Asociar a un reembolso (opcional)",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Asociar a un reembolso",
    });
    expect(dialog).toHaveTextContent(/Es opcional: puede hacerlo más adelante/);
    expect(dialog).toHaveTextContent(/Aún no tiene reembolsos registrados/);
  });

  test("al cambiar la selección avisa y vuelve a unificar como nueva versión", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await unify(user);
    await user.click(screen.getByRole("button", { name: "Volver a editar" }));
    expect(screen.getByLabelText("Nombre del PDF")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Volver al PDF generado" }),
    );
    expect(screen.queryByText(/cambiaron después de generar/)).toBeNull();

    await select(user, "Foto receta");
    expect(
      screen.getByText(/cambiaron después de generar/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "PDF generado anteriormente" }),
    ).toBeInTheDocument();
    jest.mocked(lib.consolidateLibraryDocuments).mockResolvedValue({
      document: unified({ id: "doc-v2", versionNumber: 2 }),
    });
    await user.click(screen.getByRole("button", { name: "Volver a unificar" }));
    await screen.findByRole("heading", { name: "Su PDF está listo" });
    const [first, second] = jest
      .mocked(lib.consolidateLibraryDocuments)
      .mock.calls.map(([input]) => input);
    expect(second?.replacesDocumentId).toBe("doc-new");
    expect(second?.generationKey).not.toBe(first?.generationKey);
  });

  test("si el PDF anterior ya no existe reintenta sin reemplazarlo", async () => {
    const user = userEvent.setup();
    renderLibrary();
    await unify(user);
    await select(user, "Foto receta");
    jest
      .mocked(lib.consolidateLibraryDocuments)
      .mockRejectedValueOnce(
        new ApiError("http", "x", { status: 404, code: "NOT_FOUND" }),
      )
      .mockResolvedValue({ document: unified({ id: "doc-otro" }) });
    await user.click(screen.getByRole("button", { name: "Volver a unificar" }));
    expect(
      await screen.findByText(/El PDF anterior ya no existe/),
    ).toBeInTheDocument();
    const inputs = jest
      .mocked(lib.consolidateLibraryDocuments)
      .mock.calls.map(([input]) => input);
    expect(inputs).toHaveLength(3);
    expect(inputs[1]).toHaveProperty("replacesDocumentId", "doc-new");
    expect(inputs[2]).not.toHaveProperty("replacesDocumentId");
  });

  test("correo con contactos: solo completa el de reembolsos de la aseguradora elegida", async () => {
    const user = userEvent.setup();
    jest.mocked(assistance.getProviders).mockResolvedValue({
      providers: [
        provider("org-1", "Seguros Uno", "Reembolsos", "reembolsos@uno.test"),
        provider("org-2", "Seguros Dos", "Ventas", "ventas@dos.test"),
      ],
    });
    renderLibrary();
    await unify(user);
    await user.click(
      actions().getByRole("button", { name: "Enviar por correo" }),
    );
    const dialog = within(
      await screen.findByRole("dialog", { name: "Enviar por correo" }),
    );
    const insurer = await dialog.findByRole("combobox", {
      name: "Aseguradora",
    });
    const to = dialog.getByLabelText("Correo del destinatario");
    expect(to).toHaveValue("");
    expect(dialog.getByLabelText("Asunto")).toHaveValue(
      "Solicitud de reembolso",
    );
    expect(dialog.getByLabelText("Nombre del PDF")).toHaveValue(
      "Documentacion_reembolso.pdf",
    );
    expect(dialog.getByText("El correo no adjunta el PDF")).toBeInTheDocument();
    expect(
      dialog.queryByRole("link", { name: "Abrir correo electrónico" }),
    ).toBeNull();

    await user.selectOptions(insurer, "org-1");
    expect(to).toHaveValue("reembolsos@uno.test");
    const message =
      "Estimados señores: Adjunto la documentación correspondiente a mi solicitud de reembolso por atención médica. Agradezco confirmar la recepción de los documentos e indicar el número de seguimiento asignado a mi solicitud. Saludos cordiales.";
    expect(
      dialog.getByRole("link", { name: "Abrir correo electrónico" }),
    ).toHaveAttribute(
      "href",
      `mailto:reembolsos@uno.test?subject=${encodeURIComponent("Solicitud de reembolso")}&body=${encodeURIComponent(message)}`,
    );

    // Otra aseguradora sin contacto de reembolsos: no queda el anterior ni se elige otro.
    await user.selectOptions(insurer, "org-2");
    expect(to).toHaveValue("");
    await user.click(dialog.getByRole("button", { name: "Usar este correo" }));
    expect(to).toHaveValue("ventas@dos.test");
    expect(dialog.queryByText(/se envió|recibid/i)).toBeNull();
  });

  test.each([
    ["sin contactos", /No hay contactos publicados/],
    ["si falla la consulta", /No pudimos consultar los contactos/],
  ])("correo %s: se escribe a mano y nada se envía", async (scenario, text) => {
    const user = userEvent.setup();
    if (scenario === "si falla la consulta")
      jest
        .mocked(assistance.getProviders)
        .mockRejectedValue(new ApiError("network", "x"));
    renderLibrary();
    await unify(user);
    const fetchSpy = jest.fn();
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: fetchSpy,
    });
    await user.click(
      actions().getByRole("button", { name: "Enviar por correo" }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText(text)).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Aseguradora"), "Seguros Tres");
    await user.type(
      dialog.getByLabelText("Correo del destinatario"),
      "ayuda@tres.test",
    );
    await user.clear(dialog.getByLabelText("Asunto"));
    await user.type(dialog.getByLabelText("Asunto"), "Consulta");
    const link = dialog.getByRole("link", { name: "Abrir correo electrónico" });
    expect(link.getAttribute("href")).toMatch(
      /^mailto:ayuda@tres\.test\?subject=Consulta&body=Estimados%20se/,
    );
    await user.clear(dialog.getByLabelText("Nombre del PDF"));
    await user.type(dialog.getByLabelText("Nombre del PDF"), "Mi_reembolso");
    await user.click(dialog.getByRole("button", { name: "Descargar PDF" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe(
      "Mi_reembolso.pdf",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("tras recargar, el consolidado está en «Expedientes consolidados» con su versión y acciones", async () => {
    const user = userEvent.setup();
    jest.mocked(lib.listLibraryDocuments).mockResolvedValue({
      documents: [
        report,
        unified({ versionNumber: 3 }),
        unified({
          id: "doc-linked",
          displayName: "Con_reembolso.pdf",
          claims: invoice.claims,
        }),
      ],
      total: 3,
    });
    renderLibrary();
    const group = await screen.findByRole("button", {
      name: /^Expedientes consolidados/,
    });
    expect(group).toHaveTextContent("2 documentos");
    expect(screen.getByText("Versión 3")).toBeInTheDocument();
    expect(
      screen.getByText("Reembolso: RE-2026-0001 – Psicología"),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Agrupar por"), "category");
    expect(
      screen.getByRole("button", { name: /^Expedientes consolidados/ }),
    ).toHaveTextContent("2 documentos");

    const menu = () =>
      screen.getByRole("button", {
        name: "Acciones de Documentacion_reembolso.pdf",
      });
    await user.click(menu());
    await user.click(
      screen.getByRole("menuitem", { name: "Previsualizar PDF" }),
    );
    const viewer = await screen.findByRole("dialog", {
      name: "Documentacion_reembolso.pdf",
    });
    await user.click(
      within(viewer).getByRole("button", { name: "Cerrar vista" }),
    );
    await user.click(menu());
    await user.click(screen.getByRole("menuitem", { name: "Descargar" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    await user.click(menu());
    await user.click(
      screen.getByRole("menuitem", { name: "Enviar por correo" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Enviar por correo" }),
    ).toBeInTheDocument();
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
    expect(await screen.findByText(/se cargó otra copia/)).toBeInTheDocument();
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
