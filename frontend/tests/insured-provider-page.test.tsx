import { render, screen, fireEvent } from "@testing-library/react";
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

const policy = {
  id: "policy-1",
  policyType: "medical",
  policyNumberMasked: "••••1234",
  insurerName: "Aseguradora sintética",
  insurerOrganizationId: "org-1",
  productName: "Plan de prueba",
};
const provider = {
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
  contacts: [
    {
      id: "contact-1",
      isActive: true,
      phone: "+506 2222 2222",
      email: "contacto@example.test",
      name: "Recepción",
    },
  ],
};
const vehicle = {
  ...provider,
  id: "vehicle",
  name: "Asistencia Vía Abierta",
  policyType: "auto",
};

beforeEach(() => {
  jest.mocked(useResource).mockReset();
  jest.mocked(useResource).mockImplementation((loader) =>
    loader === insurance.listPolicies
      ? ({
          data: { policies: [policy] },
          error: null,
          reload: jest.fn(),
        } as never)
      : ({
          data: { providers: [provider, vehicle] },
          error: null,
          reload: jest.fn(),
        } as never),
  );
});

test("muestra solo proveedores médicos vinculados, filtros y detalle con acciones", () => {
  render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("heading", { name: "Red de atención" }),
  ).toBeInTheDocument();
  expect(screen.getByText("1 proveedor encontrado")).toBeInTheDocument();
  expect(screen.queryByText("Asistencia Vía Abierta")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Psicología/ }));
  expect(screen.getByText("1 proveedor encontrado")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Provincia"), {
    target: { value: "1" },
  });
  expect(screen.getByText("0 proveedores encontrados")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  fireEvent.click(screen.getByRole("button", { name: "Ver información" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Llamar" })).toHaveAttribute(
    "href",
    "tel:+50622222222",
  );
  expect(screen.getByRole("link", { name: "Enviar correo" })).toHaveAttribute(
    "href",
    "mailto:contacto@example.test",
  );
  expect(screen.getByRole("link", { name: "Estimar costos" })).toHaveAttribute(
    "href",
    expect.stringContaining("policyId=policy-1"),
  );
});

test("sin vínculo confirmado explica la limitación", () => {
  jest.mocked(useResource).mockReset();
  jest.mocked(useResource).mockImplementation((loader) =>
    loader === insurance.listPolicies
      ? ({
          data: { policies: [{ ...policy, insurerOrganizationId: null }] },
          error: null,
          reload: jest.fn(),
        } as never)
      : ({
          data: { providers: [] },
          error: null,
          reload: jest.fn(),
        } as never),
  );
  render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  expect(
    screen.getByText(
      /El nombre de una aseguradora en un documento no confirma un convenio/,
    ),
  ).toBeInTheDocument();
});

test("un proveedor sin ramo se muestra rotulado", () => {
  jest.mocked(useResource).mockImplementation((loader) =>
    loader === insurance.listPolicies
      ? ({
          data: { policies: [policy] },
          error: null,
          reload: jest.fn(),
        } as never)
      : ({
          data: { providers: [{ ...provider, policyType: null }, vehicle] },
          error: null,
          reload: jest.fn(),
        } as never),
  );
  render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  expect(screen.getByText("1 proveedor encontrado")).toBeInTheDocument();
  expect(screen.getByText("ramo no especificado")).toBeInTheDocument();
});
