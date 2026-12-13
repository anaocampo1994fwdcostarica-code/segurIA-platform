// M05 está disponible solo para el asegurado.
import { fireEvent, render, screen } from "@testing-library/react";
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

it("oculta el catálogo al asegurado y conserva SeguroChat flotante", async () => {
  renderAs("insured");
  const trigger = await screen.findByRole("button", { name: /Abrir SeguroChat/ });
  fireEvent.click(trigger);
  expect(screen.getByRole("dialog", { name: /SeguroChat/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Minimizar SeguroChat" }));
  expect(screen.queryByRole("dialog", { name: /SeguroChat/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Abrir SeguroChat/ }));
  expect(screen.getByRole("dialog", { name: /SeguroChat/ })).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Agentes IA" }),
  ).not.toBeInTheDocument();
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
