// M05 está disponible solo para el asegurado.
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import { AppRoutes } from "../src/routes/AppRoutes";
import type { UserRole } from "../src/types/auth";
import { build, identity, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/pages/private/PoliciesPage", () => ({
  PoliciesPage: () => <h1>Pantalla de pólizas</h1>,
  PolicyDetailPage: () => null,
}));

function renderAs(role: UserRole) {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-1", fullName: "Persona Sintética", role } }),
  );
  built.api.getMe.mockResolvedValue({ user: { ...identity, role } });
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={["/asegurado/agentes?agent=cost_advisor"]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

// ADR 0038 (2026-12-11): M05 es el catálogo de los ocho agentes y se presenta al asegurado.
// a95b88d (13/12) lo había redirigido a /asegurado por error; esta prueba lo fija.
it("muestra el catálogo de agentes al asegurado y el menú lo enlaza", async () => {
  renderAs("insured");
  expect(
    await screen.findByRole("heading", { name: "Agentes IA" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "PolicyReader" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Agentes IA" })).toHaveAttribute(
    "href",
    "/asegurado/agentes",
  );
  expect(screen.getByRole("link", { name: "SeguroChat" })).toHaveAttribute(
    "href",
    "/asegurado/copilot",
  );
});

it("no abre la ruta a otros roles", async () => {
  renderAs("platform_admin");
  expect(
    await screen.findByText(/Administración|no tiene acceso|Restringido/i),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Agentes IA" }),
  ).not.toBeInTheDocument();
});
