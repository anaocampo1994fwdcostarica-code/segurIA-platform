// Autorización de IA real, edición de productos y directorio sin respaldo local de provincias.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  describeInsight,
  refreshLabel,
} from "../src/components/insights/insightLabels";
import ProductEditor from "../src/components/private/ProductEditor";
import AssistancePage from "../src/pages/private/AssistancePage";
import { describeAiError } from "../src/services/aiErrors";
import { ApiError } from "../src/services/api";
import * as assistance from "../src/services/assistanceService";
import * as catalogs from "../src/services/catalogService";
import * as insurance from "../src/services/insuranceService";
import type { InsightView } from "../src/types/insights";

const mockAuth = {
  authorized: (operation: (token: string) => unknown) =>
    Promise.resolve(operation("synthetic-token")),
  user: { role: "insured" },
};
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/assistanceService");
jest.mock("../src/services/catalogService");
jest.mock("../src/services/insuranceService");

beforeEach(() => jest.resetAllMocks());

const parked: InsightView<unknown> = {
  kind: "coverage",
  status: "waiting_user",
  reason: "AWAITING_AUTHORIZATION",
  stale: false,
  generatedAt: null,
  mode: null,
  canRequest: true,
  data: null,
};

it("IA real sin autorización: estado, acción y error comprensibles", () => {
  expect(describeInsight(parked)).toEqual({
    label: "Pendiente",
    tone: "warning",
    message:
      "Pendiente: el procesamiento con IA real no está autorizado. La solicitud se conserva y no se ha generado ningún resultado.",
  });
  expect(describeInsight({ ...parked, data: {} }).message).toMatch(
    /se muestra el resultado anterior/,
  );
  expect(refreshLabel([parked])).toBe("Solicitar análisis");
  expect(
    describeAiError(
      new ApiError("http", "texto del servidor", {
        status: 403,
        code: "AI_REAL_NOT_AUTHORIZED",
      }),
      "genérico",
    ),
  ).toMatch(/no está autorizado/);
});

const product: insurance.InsuranceProductSummary = {
  id: "product-1",
  organizationId: "org-1",
  organizationName: "Aseguradora sintética",
  policyType: "auto",
  name: "Auto sintético",
  productCode: "AUTO-01",
  category: { id: "cat-old", label: "Anterior" },
  isActive: true,
  termsVersions: [],
};
const categories = [
  { id: "cat-new", label: "Colectivo" } as catalogs.CatalogItem,
];

function editor(onSaved = jest.fn()) {
  render(
    <ProductEditor
      product={product}
      categories={categories}
      categoriesError={null}
      onRetryCategories={jest.fn()}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

it("edita solo lo cambiado y pide confirmación antes de desactivar", async () => {
  const user = userEvent.setup();
  const onSaved = editor();
  await user.click(
    screen.getByRole("button", { name: "Editar Auto sintético" }),
  );
  await user.selectOptions(
    screen.getByLabelText("Nueva categoría"),
    "Sin categoría",
  );
  await user.click(screen.getByLabelText("Producto activo"));
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(insurance.updateInsuranceProduct).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Sí, desactivar" }));
  expect(insurance.updateInsuranceProduct).toHaveBeenCalledWith(
    "product-1",
    { categoryItemId: null, isActive: false },
    "synthetic-token",
  );
  expect(await screen.findByText("Producto actualizado.")).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("button", { name: "Editar Auto sintético" }),
  ).toHaveFocus();
});

it("conserva el formulario si falla y valida el nombre", async () => {
  const user = userEvent.setup();
  jest
    .mocked(insurance.updateInsuranceProduct)
    .mockRejectedValue(new Error("sin red"));
  const onSaved = editor();
  await user.click(
    screen.getByRole("button", { name: "Editar Auto sintético" }),
  );
  const name = screen.getByLabelText("Nuevo nombre");
  await user.clear(name);
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(screen.getByText("Escriba al menos 2 caracteres.")).toBeVisible();
  await user.type(name, "Auto renovado");
  await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos guardar los cambios.",
  );
  expect(name).toHaveValue("Auto renovado");
  expect(onSaved).not.toHaveBeenCalled();
});

function directory() {
  jest.mocked(assistance.getProviders).mockResolvedValue({ providers: [] });
  render(
    <MemoryRouter initialEntries={["/asegurado/proveedores"]}>
      <AssistancePage />
    </MemoryRouter>,
  );
}

it("directorio: si falla el catálogo avisa, permite reintentar y no inventa provincias", async () => {
  const user = userEvent.setup();
  jest.mocked(catalogs.listCatalog).mockRejectedValue(new Error("sin red"));
  directory();
  const retry = await screen.findByRole("button", {
    name: "Reintentar la carga de catálogos",
  });
  expect(screen.queryByLabelText("Provincia")).toBeNull();
  expect(screen.getByLabelText("Buscar proveedor")).toBeEnabled();
  jest.mocked(catalogs.listCatalog).mockImplementation(async () => ({
    items: [{ label: "Limón" } as catalogs.CatalogItem],
  }));
  await user.click(retry);
  expect(await screen.findByLabelText("Provincia")).toBeInTheDocument();
});

it("directorio: catálogo de provincias vacío se explica y no muestra el filtro", async () => {
  jest
    .mocked(catalogs.listCatalog)
    .mockImplementation(async () => ({ items: [] }));
  directory();
  expect(
    await screen.findByText(/catálogo de provincias está vacío/),
  ).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByLabelText("Provincia")).toBeNull());
});
