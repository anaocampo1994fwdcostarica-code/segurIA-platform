// Regresión: Red de atención se quedaba en «Cargando proveedores…» y consultaba sin parar porque la función
// que se pasa a useResource se creaba en cada render. Aquí NO se simula useResource: se usa el real.
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InsuredProviderPage from "../src/pages/private/InsuredProviderPage";
import * as assistance from "../src/services/assistanceService";
import * as insurance from "../src/services/insuranceService";

// Referencia estable, como la del contexto de autenticación real.
const mockAuth = {
  authorized: (operation: (token: string) => unknown) => operation("token"),
};
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("../src/services/insuranceService", () => ({
  listPolicies: jest.fn(),
}));
jest.mock("../src/services/assistanceService", () => ({
  getProviders: jest.fn(),
}));

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });

beforeEach(() => {
  jest.mocked(insurance.listPolicies).mockResolvedValue({
    policies: [
      {
        id: "policy-1",
        policyType: "medical",
        policyNumberMasked: "••••1234",
        insurerName: "Aseguradora sintética",
        insurerOrganizationId: "org-1",
        productName: "Plan de prueba",
      },
    ],
  } as never);
  jest
    .mocked(assistance.getProviders)
    .mockResolvedValue({ providers: [] } as never);
});

test("consulta los proveedores una sola vez y no vuelve a hacerlo al renderizar de nuevo", async () => {
  const { rerender } = render(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  await settle();
  expect(assistance.getProviders).toHaveBeenCalledTimes(1);
  expect(assistance.getProviders).toHaveBeenCalledWith("token", {
    policyType: "medical",
  });
  expect(insurance.listPolicies).toHaveBeenCalledTimes(1);

  // Un nuevo render del mismo componente no debe disparar otra consulta.
  rerender(
    <MemoryRouter>
      <InsuredProviderPage />
    </MemoryRouter>,
  );
  await settle();
  expect(assistance.getProviders).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Cargando proveedores…")).not.toBeInTheDocument();
});
