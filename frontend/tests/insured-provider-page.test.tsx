import { render, screen, fireEvent, within } from "@testing-library/react";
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

test("presenta tabla, insignia de red y panel de detalle", () => {
  render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("heading", { name: "Red de atención" }),
  ).toBeInTheDocument();
  const table = screen.getByRole("table", {
    name: "Proveedores de salud y servicios disponibles",
  });
  expect(table).toHaveTextContent("Centro de Psicología Bienestar");
  expect(within(table).getByText("En red")).toBeInTheDocument();
  expect(
    within(table).getByRole("columnheader", { name: "Proveedor" }),
  ).toBeInTheDocument();
  expect(
    within(table).queryByRole("columnheader", { name: "Modalidad" }),
  ).toBeNull();
  const row = table.querySelector("tbody tr")!;
  row.focus();
  fireEvent.keyDown(row, { key: "Enter" });
  expect(
    screen.getByRole("complementary", {
      name: "Centro de Psicología Bienestar",
    }),
  ).toBeInTheDocument();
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
    screen.getByText(/Su póliza aún no tiene una aseguradora confirmada/),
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
  expect(screen.getByRole("table")).toHaveTextContent(
    "Centro de Psicología Bienestar",
  );
  expect(screen.getAllByText("En red")).toHaveLength(1);
});
