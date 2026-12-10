import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import InsurerContacts from "../src/components/insights/InsurerContacts";
import PublicFAQ from "../src/components/public/PublicFAQ";
import CatalogAdminPage from "../src/pages/private/CatalogAdminPage";
import * as catalogs from "../src/services/catalogService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/catalogService");

const authorized = (operation: (token: string) => unknown) =>
  Promise.resolve(operation("token"));
const renderAdmin = (role: "platform_admin" | "insurer_manager") =>
  render(
    <AuthContext.Provider value={{ user: { role }, authorized } as never}>
      <CatalogAdminPage />
    </AuthContext.Provider>,
  );

beforeEach(() => {
  jest.mocked(catalogs.listManagedCatalog).mockResolvedValue({ items: [] });
});

test("preguntas frecuentes: error con reintento y estado vacío", async () => {
  jest
    .mocked(catalogs.getPublicCatalog)
    .mockRejectedValueOnce(new Error("sin red"))
    .mockResolvedValueOnce({ items: [] });
  render(<PublicFAQ />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar las preguntas frecuentes.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(
    await screen.findByText("Aún no hay preguntas frecuentes publicadas."),
  ).toBeInTheDocument();
});

test("el gestor solo administra catálogos de su organización", async () => {
  renderAdmin("insurer_manager");
  expect(await screen.findByText(/Este catálogo está vacío/)).toBeVisible();
  const options = screen.getAllByRole("option").map((item) => item.textContent);
  expect(options).toContain("Categorías de producto");
  expect(options).not.toContain("Provincias");
  expect(options).not.toContain("Preguntas frecuentes públicas");
  expect(catalogs.listManagedCatalog).toHaveBeenCalledWith(
    "token",
    "organization",
    "product_category",
  );
});

test("el administrador crea un elemento global", async () => {
  jest.mocked(catalogs.createCatalogItem).mockResolvedValue({} as never);
  renderAdmin("platform_admin");
  await screen.findByText(/Este catálogo está vacío/);
  await userEvent.type(screen.getByLabelText("Código"), "colectivo");
  await userEvent.type(screen.getByLabelText("Nombre"), "Colectivo");
  await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
  expect(await screen.findByText("Elemento creado.")).toBeVisible();
  expect(catalogs.createCatalogItem).toHaveBeenCalledWith(
    "token",
    "admin",
    "product_category",
    expect.objectContaining({ code: "colectivo", label: "Colectivo" }),
  );
});

test("contactos del trámite: marca sintética y vacío sin inventar datos", () => {
  const { rerender } = render(<InsurerContacts contacts={[]} />);
  expect(screen.getByText(/No hay contactos vigentes/)).toBeInTheDocument();
  rerender(
    <InsurerContacts
      contacts={[
        {
          id: "c1",
          dataOrigin: "synthetic",
          name: "Central sintética",
          role: null,
          phone: "0000-0000",
          email: null,
          providerName: "Proveedor sintético",
          source: {
            name: "Fuente sintética",
            url: null,
            updatedAt: "2026-12-01",
            verifiedAt: "2026-12-02T12:00:00Z",
          },
        },
      ]}
    />,
  );
  expect(screen.getByText("Dato sintético de prueba")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "0000-0000" })).toHaveAttribute(
    "href",
    "tel:0000-0000",
  );
  expect(screen.getByText(/Fuente: Fuente sintética/)).toHaveTextContent(
    "01/12/2026",
  );
});
