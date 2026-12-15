// Administración de catálogos: lo que ve y puede hacer quien administra cada lista, cómo se edita,
// se desactiva (no hay borrado) y qué ocurre cuando el servidor falla. Datos sintéticos.
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import CatalogAdminPage from "../src/pages/private/CatalogAdminPage";
import * as catalogs from "../src/services/catalogService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/catalogService");

const authorized = (operation: (token: string) => unknown) =>
  Promise.resolve(operation("token"));
const renderAdmin = () =>
  render(
    <AuthContext.Provider
      value={{ user: { role: "platform_admin" }, authorized } as never}
    >
      <CatalogAdminPage />
    </AuthContext.Provider>,
  );
const item = (overrides: object = {}) =>
  ({
    id: "item-1",
    catalogCode: "product_category",
    code: "colectivo",
    label: "Colectivo",
    value: null,
    scope: "global",
    parentId: null,
    sortOrder: 3,
    isActive: true,
    source: null,
    ...overrides,
  }) as never;
const chooseCatalog = (name: string) =>
  fireEvent.change(screen.getByLabelText("Catálogo"), {
    target: { value: name },
  });

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(catalogs.listManagedCatalog).mockResolvedValue({ items: [] });
  jest.mocked(catalogs.listCatalog).mockResolvedValue({ items: [] });
  jest.mocked(catalogs.updateCatalogItem).mockResolvedValue({} as never);
  jest.mocked(catalogs.createCatalogItem).mockResolvedValue({} as never);
});

describe("lectura de un catálogo", () => {
  test("cada elemento muestra su estado, código, orden y su fuente o que no está verificado", async () => {
    jest.mocked(catalogs.listManagedCatalog).mockResolvedValue({
      items: [
        item({
          source: {
            name: "Documento interno",
            url: null,
            updatedAt: "2026-12-01",
          },
        }),
        item({
          id: "item-2",
          code: "individual",
          label: "Individual",
          isActive: false,
          sortOrder: 0,
        }),
        item({
          id: "item-3",
          code: "sin-fecha",
          label: "Sin fecha",
          source: { name: "Fuente", url: null, updatedAt: null },
        }),
      ],
    });
    renderAdmin();
    const colectivo = (
      await screen.findByRole("heading", { name: "Colectivo" })
    ).closest("article")!;
    expect(within(colectivo).getByText("Activo")).toBeInTheDocument();
    expect(
      within(colectivo).getByText(/Código colectivo · orden 3/),
    ).toBeInTheDocument();
    expect(
      within(colectivo).getByText(/Fuente: Documento interno · /),
    ).toBeInTheDocument();
    const individual = screen
      .getByRole("heading", { name: "Individual" })
      .closest("article")!;
    expect(within(individual).getByText("Inactivo")).toBeInTheDocument();
    expect(
      within(individual).getByText("Sin fuente: dato sin verificar."),
    ).toBeInTheDocument();
    const sinFecha = screen
      .getByRole("heading", { name: "Sin fecha" })
      .closest("article")!;
    expect(within(sinFecha).getByText("Fuente: Fuente")).toBeInTheDocument();
  });

  test("si no puede cargar el catálogo lo avisa y permite reintentar", async () => {
    jest
      .mocked(catalogs.listManagedCatalog)
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValueOnce({ items: [] });
    renderAdmin();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar el catálogo.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText(/Este catálogo está vacío/),
    ).toBeInTheDocument();
  });

  test("un cantón muestra a qué provincia pertenece", async () => {
    jest.mocked(catalogs.listCatalog).mockResolvedValue({
      items: [item({ id: "prov-1", label: "San José", code: "sj" })],
    } as never);
    jest.mocked(catalogs.listManagedCatalog).mockImplementation(
      async (_token, _area, code) =>
        ({
          items:
            code === "canton"
              ? [
                  item({
                    id: "cant-1",
                    catalogCode: "canton",
                    code: "escazu",
                    label: "Escazú",
                    parentId: "prov-1",
                  }),
                ]
              : [],
        }) as never,
    );
    renderAdmin();
    await screen.findByText(/Este catálogo está vacío|Colectivo/);
    chooseCatalog("canton");
    expect(
      await screen.findByText(/Código escazu · orden 3 · San José/),
    ).toBeInTheDocument();
    expect(catalogs.listCatalog).toHaveBeenCalledWith("token", "province");
  });
});

describe("agregar", () => {
  test("un cantón exige elegir su provincia y la envía con el elemento", async () => {
    jest.mocked(catalogs.listCatalog).mockResolvedValue({
      items: [item({ id: "prov-1", label: "San José", code: "sj" })],
    } as never);
    renderAdmin();
    await screen.findByText(/Este catálogo está vacío/);
    chooseCatalog("canton");
    const province = await screen.findByLabelText("Provincia");
    await within(province).findByRole("option", { name: "San José" });
    await userEvent.type(screen.getByLabelText("Código"), "escazu");
    await userEvent.type(screen.getByLabelText("Nombre"), "Escazú");
    fireEvent.change(province, { target: { value: "prov-1" } });
    await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByText("Elemento creado.")).toBeInTheDocument();
    expect(catalogs.createCatalogItem).toHaveBeenCalledWith(
      "token",
      "admin",
      "canton",
      expect.objectContaining({
        code: "escazu",
        label: "Escazú",
        parentId: "prov-1",
      }),
    );
  });

  test("una pregunta frecuente pide pregunta y respuesta y las envía", async () => {
    renderAdmin();
    await screen.findByText(/Este catálogo está vacío/);
    chooseCatalog("public_faq");
    await userEvent.type(
      await screen.findByLabelText("Código"),
      "como-registrarme",
    );
    await userEvent.type(
      screen.getByLabelText("Pregunta"),
      "¿Cómo me registro?",
    );
    await userEvent.type(
      screen.getByLabelText("Respuesta"),
      "Desde la página de inicio.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() =>
      expect(catalogs.createCatalogItem).toHaveBeenCalledWith(
        "token",
        "admin",
        "public_faq",
        expect.objectContaining({
          code: "como-registrarme",
          label: "¿Cómo me registro?",
          value: "Desde la página de inicio.",
        }),
      ),
    );
  });

  test("si el servidor rechaza el alta avisa, conserva lo escrito y no confirma", async () => {
    jest
      .mocked(catalogs.createCatalogItem)
      .mockRejectedValue(new Error("duplicado"));
    renderAdmin();
    await screen.findByText(/Este catálogo está vacío/);
    await userEvent.type(screen.getByLabelText("Código"), "colectivo");
    await userEvent.type(screen.getByLabelText("Nombre"), "Colectivo");
    await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo guardar. Revise los datos y que el código no esté repetido.",
    );
    expect(screen.queryByText("Elemento creado.")).toBeNull();
    expect(screen.getByLabelText("Nombre")).toHaveValue("Colectivo");
  });

  test("cambiar de catálogo limpia el aviso de error anterior", async () => {
    jest.mocked(catalogs.createCatalogItem).mockRejectedValue(new Error("x"));
    renderAdmin();
    await screen.findByText(/Este catálogo está vacío/);
    await userEvent.type(screen.getByLabelText("Código"), "a");
    await userEvent.type(screen.getByLabelText("Nombre"), "A");
    await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
    await screen.findByRole("alert");
    chooseCatalog("service");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("editar y desactivar", () => {
  beforeEach(() => {
    jest.mocked(catalogs.listManagedCatalog).mockResolvedValue({
      items: [
        item({
          source: {
            name: "Documento interno",
            url: "https://ejemplo.test/fuente",
            updatedAt: "2026-12-01",
          },
        }),
        item({
          id: "item-2",
          code: "individual",
          label: "Individual",
          isActive: false,
        }),
      ],
    });
  });

  test("editar carga el elemento sin permitir cambiar su código y guarda los cambios", async () => {
    renderAdmin();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar Colectivo" }),
    );
    expect(
      screen.getByRole("heading", { name: "Editar elemento" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Código")).toBeNull();
    expect(screen.getByLabelText("Nombre")).toHaveValue("Colectivo");
    expect(screen.getByLabelText("Orden")).toHaveValue(3);
    expect(screen.getByLabelText("Fuente (opcional)")).toHaveValue(
      "Documento interno",
    );
    expect(screen.getByLabelText("Enlace de la fuente (opcional)")).toHaveValue(
      "https://ejemplo.test/fuente",
    );
    await userEvent.clear(screen.getByLabelText("Nombre"));
    await userEvent.type(screen.getByLabelText("Nombre"), "Colectivo nuevo");
    await userEvent.click(
      screen.getByRole("button", { name: "Guardar cambios" }),
    );
    expect(
      await screen.findByText("Elemento actualizado."),
    ).toBeInTheDocument();
    expect(catalogs.updateCatalogItem).toHaveBeenCalledWith(
      "token",
      "admin",
      "product_category",
      "item-1",
      expect.objectContaining({
        label: "Colectivo nuevo",
        sortOrder: 3,
        sourceName: "Documento interno",
      }),
    );
    expect(catalogs.createCatalogItem).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Agregar elemento" }),
    ).toBeInTheDocument();
  });

  test("cancelar la edición vuelve a agregar sin guardar", async () => {
    renderAdmin();
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar Colectivo" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Cancelar edición" }),
    );
    expect(
      screen.getByRole("heading", { name: "Agregar elemento" }),
    ).toBeInTheDocument();
    expect(catalogs.updateCatalogItem).not.toHaveBeenCalled();
  });

  test("desactivar y reactivar cambian solo el estado y recargan la lista", async () => {
    renderAdmin();
    await userEvent.click(
      await screen.findByRole("button", { name: "Desactivar Colectivo" }),
    );
    await waitFor(() =>
      expect(catalogs.updateCatalogItem).toHaveBeenCalledWith(
        "token",
        "admin",
        "product_category",
        "item-1",
        { isActive: false },
      ),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Reactivar Individual" }),
    );
    await waitFor(() =>
      expect(catalogs.updateCatalogItem).toHaveBeenCalledWith(
        "token",
        "admin",
        "product_category",
        "item-2",
        { isActive: true },
      ),
    );
    expect(
      catalogs.listManagedCatalog.mock.calls.length,
    ).toBeGreaterThanOrEqual(3);
  });

  test("si no puede cambiar el estado lo avisa y no recarga", async () => {
    jest.mocked(catalogs.updateCatalogItem).mockRejectedValue(new Error("x"));
    renderAdmin();
    await userEvent.click(
      await screen.findByRole("button", { name: "Desactivar Colectivo" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cambiar el estado.",
    );
    expect(jest.mocked(catalogs.listManagedCatalog)).toHaveBeenCalledTimes(1);
  });
});
