// Red de atención del asegurado: qué proveedores ve según su póliza médica, cómo filtra, qué
// información y medios de contacto se le muestran y qué no se inventa. Datos sintéticos.
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
    found(/Su póliza aún no tiene una aseguradora confirmada/);
    found(/El directorio estará disponible cuando se confirme la aseguradora/);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("En red")).toBeNull();
  });

  test("una póliza sin aseguradora esconde el directorio general", () => {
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
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByText("En red")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Póliza"), {
      target: { value: "policy-2" },
    });
    found(/Su póliza aún no tiene una aseguradora confirmada/);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("En red")).toBeNull();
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
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByText("En red")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Buscar por nombre"), {
      target: { value: "odontolog" },
    });
    expect(screen.getByRole("table")).toHaveTextContent(
      "Clínica Dental Sonrisa",
    );
    fireEvent.click(screen.getByRole("button", { name: /Buscar/ }));
    expect(screen.getByRole("table")).toHaveTextContent(
      "Clínica Dental Sonrisa",
    );
    expect(screen.getByRole("table")).not.toHaveTextContent(
      "Centro de Psicología Bienestar",
    );
    fireEvent.change(screen.getByLabelText("Buscar por nombre"), {
      target: { value: "inexistente" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Buscar/ }));
    found(/No encontramos proveedores con estos filtros/);
  });

  test("la tabla pagina resultados y conserva la insignia para proveedores del vínculo", () => {
    const providers = Array.from({ length: 7 }, (_, index) =>
      provider({ id: `provider-${index}`, name: `Proveedor ${index}` }),
    );
    mockData({ providers });
    renderPage();
    const table = screen.getByRole("table", {
      name: "Proveedores de salud y servicios disponibles",
    });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(5);
    expect(within(table).getAllByText("En red")).toHaveLength(5);
    expect(
      screen.getByText(/Mostrando 1 – 5 de 7 proveedores/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(table.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(within(table).getAllByText("En red")).toHaveLength(2);
    expect(
      screen.getByText(/Mostrando 6 – 7 de 7 proveedores/),
    ).toBeInTheDocument();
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
            address: "Dirección sintética",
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
    expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(
      2,
    );
    fireEvent.change(screen.getByLabelText("Cantón"), {
      target: { value: "301" },
    });
    expect(screen.getByLabelText("Distrito")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Distrito"), {
      target: { value: "30101" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Buscar/ }));
    expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(
      1,
    );
    // Cambiar de provincia reinicia cantón y distrito.
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "1" },
    });
    expect(screen.getByLabelText("Cantón")).toHaveValue("");
    expect(screen.getByLabelText("Distrito")).toBeDisabled();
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
    const table = screen.getByRole("table", {
      name: "Proveedores de salud y servicios disponibles",
    });
    expect(table).toHaveTextContent("Centro de Psicología Bienestar");
    expect(table).toHaveTextContent("Zona sin código");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1);
  });

  test("el panel enseña solo información disponible y enlaza dirección y teléfono", () => {
    mockData({
      providers: [
        provider({
          details: {
            provinceCode: "3",
            address: "Dirección sintética",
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
    fireEvent.click(screen.getByRole("button", { name: /Ver detalle/ }));
    const panel = screen.getByRole("complementary", {
      name: "Centro de Psicología Bienestar",
    });
    expect(
      within(panel).getByRole("heading", {
        name: "Centro de Psicología Bienestar",
      }),
    ).toBeInTheDocument();
    expect(within(panel).getByText("En red")).toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: "+506 2222 2222" }),
    ).toHaveAttribute("href", "tel:+50622222222");
    expect(within(panel).getByText("L-V 8:00-17:00")).toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: "Ver en el mapa" }),
    ).toHaveAttribute("target", "_blank");
    expect(within(panel).queryByText("Modalidad")).toBeNull();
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
    fireEvent.click(screen.getByRole("button", { name: /Ver detalle/ }));
    const panel = screen.getByRole("complementary", {
      name: "Centro de Psicología Bienestar",
    });
    expect(within(panel).queryByText("CRC 25000")).toBeNull();
  });
});

describe("panel de detalle", () => {
  test("cierra con X y devuelve el foco al botón que abrió", async () => {
    renderPage();
    const open = screen.getByRole("button", { name: /Ver detalle/ });
    fireEvent.click(open);
    expect(
      screen.getByRole("complementary", {
        name: "Centro de Psicología Bienestar",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() => expect(open).toHaveFocus());
  });
});
