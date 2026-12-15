// Red de atención del asegurado: qué proveedores ve según su póliza médica, cómo filtra, qué
// información y medios de contacto se le muestran y qué no se inventa. Datos sintéticos.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InsuredProviderPage from "../src/pages/private/InsuredProviderPage";
import { useResource } from "../src/hooks/useResource";
import * as insurance from "../src/services/insuranceService";

jest.mock("../src/hooks/useResource", () => ({ useResource: jest.fn() }));
jest.mock("../src/services/insuranceService", () => ({
  listPolicies: jest.fn(),
}));
jest.mock("../src/services/assistanceService", () => ({
  getProviders: jest.fn(),
}));

const linkedPolicy = {
  id: "policy-1",
  policyType: "medical",
  policyNumberMasked: "••••1234",
  insurerName: "Aseguradora sintética",
  insurerOrganizationId: "org-1",
  productName: "Plan de prueba",
};
const unlinkedPolicy = {
  id: "policy-2",
  policyType: "medical",
  policyNumberMasked: "••••9999",
  insurerName: null,
  insurerOrganizationId: null,
  productName: null,
};
const contact = (overrides: object = {}) => ({
  id: "contact-1",
  isActive: true,
  phone: "+506 2222 2222",
  email: "contacto@example.test",
  name: "Recepción",
  ...overrides,
});
const provider = (overrides: object = {}) => ({
  id: "provider-1",
  organizationId: "org-1",
  organizationName: "Aseguradora sintética",
  name: "Centro de Psicología Bienestar",
  policyType: "medical",
  category: "Centro médico",
  specialty: "Psicología clínica",
  services: ["Psicología"],
  location: "Cartago",
  serviceArea: null,
  status: "active",
  dataOrigin: "synthetic",
  visibility: "insured",
  details: {
    provinceCode: "3",
    cantonCode: "301",
    districtCode: "30101",
    paymentMode: "direct",
    appointmentRequired: true,
    address: "Dirección sintética",
    plans: ["Plan de prueba"],
  },
  source: {
    name: "Fuente sintética",
    updatedAt: "2026-12-01",
    verifiedAt: "2026-12-01",
    url: null,
  },
  contacts: [contact()],
  ...overrides,
});

function mockData({
  policies = [linkedPolicy],
  providers = [provider()],
  providersError = null as string | null,
  reload = jest.fn(),
}: {
  policies?: object[];
  providers?: object[] | null;
  providersError?: string | null;
  reload?: jest.Mock;
} = {}) {
  jest.mocked(useResource).mockImplementation((loader) =>
    loader === insurance.listPolicies
      ? ({ data: { policies }, error: null, reload: jest.fn() } as never)
      : ({
          data: providers ? { providers } : null,
          error: providersError,
          reload,
        } as never),
  );
}
const renderPage = () =>
  render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
const found = (text: string) =>
  expect(screen.getByText(text)).toBeInTheDocument();

beforeEach(() => {
  jest.mocked(useResource).mockReset();
  mockData();
});

describe("según la póliza médica", () => {
  test("sin póliza médica lo dice y no inventa aseguradora", () => {
    mockData({ policies: [] });
    renderPage();
    found("No hay una póliza médica registrada.");
    found("Sin aseguradora vinculada");
  });

  test("al elegir una póliza sin aseguradora vinculada explica que el directorio puede no servirle", () => {
    mockData({
      policies: [linkedPolicy, unlinkedPolicy],
      providers: [
        provider(),
        provider({
          id: "p2",
          name: "Clínica de otra aseguradora",
          organizationId: "org-2",
        }),
      ],
    });
    renderPage();
    found("Aseguradora sintética");
    found("1 proveedor encontrado");
    fireEvent.change(screen.getByLabelText("Póliza elegida"), {
      target: { value: "policy-2" },
    });
    found("Sin aseguradora vinculada");
    expect(
      screen.getByText(/Vínculo con aseguradora no confirmado/),
    ).toBeInTheDocument();
    expect(screen.getByText(/no confirma un convenio/)).toBeInTheDocument();
    found("2 proveedores encontrados");
  });
});

describe("filtros", () => {
  test("la búsqueda por texto se aplica al enviar y, sin coincidencias, orienta", () => {
    mockData({
      providers: [
        provider(),
        provider({
          id: "p2",
          name: "Clínica Dental Sonrisa",
          specialty: "Odontología",
          services: ["Limpieza"],
          category: "Clínica",
        }),
      ],
    });
    renderPage();
    found("2 proveedores encontrados");
    fireEvent.change(screen.getByLabelText(/Buscar médico/), {
      target: { value: "odontolog" },
    });
    found("2 proveedores encontrados");
    fireEvent.click(screen.getByRole("button", { name: "Buscar proveedores" }));
    found("1 proveedor encontrado");
    expect(
      screen.getByRole("heading", { name: "Clínica Dental Sonrisa" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Buscar médico/), {
      target: { value: "inexistente" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buscar proveedores" }));
    found("0 proveedores encontrados");
    expect(
      screen.getByText(/No hay proveedores que coincidan con los filtros/),
    ).toBeInTheDocument();
  });

  test("filtra por modalidad de pago y «Por confirmar» agrupa lo sin dato", () => {
    mockData({
      providers: [
        provider(),
        provider({
          id: "p2",
          name: "Sin modalidad",
          details: { provinceCode: "3" },
        }),
      ],
    });
    renderPage();
    fireEvent.change(screen.getByLabelText("Modalidad de atención"), {
      target: { value: "direct" },
    });
    found("1 proveedor encontrado");
    fireEvent.change(screen.getByLabelText("Modalidad de atención"), {
      target: { value: "unknown" },
    });
    found("1 proveedor encontrado");
    expect(
      screen.getByRole("heading", { name: "Sin modalidad" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Modalidad de atención"), {
      target: { value: "reimbursement" },
    });
    found("0 proveedores encontrados");
  });

  test("provincia, cantón y distrito se habilitan en cascada y reducen los resultados", () => {
    mockData({
      providers: [
        provider(),
        provider({
          id: "p2",
          name: "Otro distrito",
          details: {
            provinceCode: "3",
            cantonCode: "301",
            districtCode: "30102",
          },
        }),
      ],
    });
    renderPage();
    expect(screen.getByLabelText("Cantón")).toBeDisabled();
    expect(screen.getByLabelText("Distrito")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "3" },
    });
    expect(screen.getByLabelText("Cantón")).toBeEnabled();
    found("2 proveedores encontrados");
    fireEvent.change(screen.getByLabelText("Cantón"), {
      target: { value: "301" },
    });
    expect(screen.getByLabelText("Distrito")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Distrito"), {
      target: { value: "30101" },
    });
    found("1 proveedor encontrado");
    // Cambiar de provincia reinicia cantón y distrito.
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "1" },
    });
    expect(screen.getByLabelText("Cantón")).toHaveValue("");
    expect(screen.getByLabelText("Distrito")).toBeDisabled();
  });

  test("el tipo de atención se activa y se desactiva al pulsarlo de nuevo", () => {
    renderPage();
    const pharmacy = screen.getByRole("button", {
      name: /Farmacias/,
    });
    fireEvent.click(pharmacy);
    expect(pharmacy).toHaveAttribute("aria-pressed", "true");
    found("0 proveedores encontrados");
    fireEvent.click(pharmacy);
    expect(pharmacy).toHaveAttribute("aria-pressed", "false");
    found("1 proveedor encontrado");
  });
});

describe("carga del directorio", () => {
  test("si falla avisa y permite reintentar", () => {
    const reload = jest.fn();
    mockData({
      providers: null,
      providersError: "No pudimos cargar los proveedores.",
      reload,
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar los proveedores.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reload).toHaveBeenCalled();
  });
});

describe("información de cada proveedor", () => {
  test("lo que no consta se muestra como por confirmar, sin inventarlo", () => {
    mockData({
      providers: [
        provider({
          services: [],
          location: "Zona sin código",
          contacts: [contact({ phone: "123", email: "no-es-correo" })],
          details: { paymentMode: undefined },
        }),
      ],
    });
    renderPage();
    const card = screen
      .getByRole("heading", { name: "Centro de Psicología Bienestar" })
      .closest("article")!;
    expect(
      within(card).getByText(/Servicios por confirmar/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Ubicación: Zona sin código"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Modalidad: Por confirmar"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Teléfono: Por confirmar"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Cita previa: por confirmar"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Preautorización: consultar condiciones"),
    ).toBeInTheDocument();
  });

  test("distingue la atención con cita y sin cita registrada", () => {
    mockData({
      providers: [
        provider({ id: "a", name: "Con cita" }),
        provider({
          id: "b",
          name: "Sin cita",
          details: {
            appointmentRequired: false,
            preauthorization: "Requerida",
          },
        }),
      ],
    });
    renderPage();
    found("Atención previa cita");
    found("Atención sin cita registrada");
    found("Preautorización: Requerida");
  });

  test("el detalle muestra sitio web, horario, requisitos y la tarifa solo si está vigente", () => {
    mockData({
      providers: [
        provider({
          details: {
            provinceCode: "3",
            website: "https://ejemplo.test",
            hours: "L-V 8:00-17:00",
            requirements: "Cédula",
            preauthorization: "Requerida",
            plans: [],
            recognizedRate: {
              currency: "CRC",
              amount: "25000",
              effectiveUntil: "2999-12-31",
            },
          },
        }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Ver información" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("link", { name: "Visitar sitio" })).toHaveAttribute(
      "href",
      "https://ejemplo.test",
    );
    dialog.getByText("L-V 8:00-17:00");
    dialog.getByText("Cédula");
    dialog.getByText("No confirmados");
    dialog.getByText("CRC 25000");
    expect(
      dialog.getByRole("link", { name: "Preanálisis de cobertura" }),
    ).toHaveAttribute("href", expect.stringContaining("providerId=provider-1"));
    expect(
      dialog.getByRole("link", { name: "Consultar mis beneficios" }),
    ).toBeInTheDocument();
  });

  test("una tarifa vencida no se muestra como reconocida", () => {
    mockData({
      providers: [
        provider({
          details: {
            provinceCode: "3",
            recognizedRate: {
              currency: "CRC",
              amount: "25000",
              effectiveUntil: "2020-01-01",
            },
          },
        }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Ver información" }));
    const dialog = within(screen.getByRole("dialog"));
    dialog.getByText("No registrada o no vigente");
    expect(dialog.queryByText("CRC 25000")).toBeNull();
  });
});

describe("contactar y cerrar", () => {
  test("sin medios de contacto confirmados lo avisa y no ofrece llamar ni escribir", () => {
    mockData({
      providers: [provider({ contacts: [contact({ isActive: false })] })],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Contactar" }));
    const dialog = within(screen.getByRole("dialog"));
    dialog.getByText("Este proveedor no tiene medios de contacto confirmados.");
    expect(dialog.queryByRole("link", { name: "Llamar" })).toBeNull();
    expect(dialog.queryByRole("link", { name: "Enviar correo" })).toBeNull();
  });

  test("con contacto vigente ofrece llamar y escribir", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Contactar" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("link", { name: "Llamar" })).toHaveAttribute(
      "href",
      "tel:+50622222222",
    );
    expect(dialog.getByRole("link", { name: "Enviar correo" })).toHaveAttribute(
      "href",
      "mailto:contacto@example.test",
    );
  });

  test("el detalle se cierra con el botón o al pulsar fuera", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Ver información" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Contactar" }));
    const backdrop = screen.getByRole("dialog").parentElement!;
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseDown(backdrop);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
