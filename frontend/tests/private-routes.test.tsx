// Tarea 1.6: protección de rutas por rol, redirección por rol, portales y cierre de sesión.
// La sesión se restaura con el coordinador real y una API simulada (datos sintéticos).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import RequireAuth from "../src/auth/RequireAuth";
import RequireRole, { RoleHomeRedirect } from "../src/auth/RequireRole";
import { roleHome } from "../src/auth/roleHome";
import PrivateLayout from "../src/components/private/PrivateLayout";
import {
  AdminHomePage,
  InsuredHomePage,
  InsurerHomePage,
} from "../src/pages/private/PortalHomePages";
import type { UserRole } from "../src/types/auth";
import { build, httpError, identity, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

function renderAs(role: UserRole | null, entry: string) {
  const built = build();
  if (role) {
    built.api.refreshSession.mockImplementation(async () =>
      session({
        user: { id: "u-1", fullName: "Persona Sintética", role },
      }),
    );
  } else {
    built.api.refreshSession.mockRejectedValue(httpError(401));
  }
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/iniciar-sesion" element={<p>Pantalla de acceso</p>} />
          <Route element={<RequireAuth />}>
            <Route path="/mi-cuenta" element={<p>Mi cuenta</p>} />
            <Route path="/inicio" element={<RoleHomeRedirect />} />
            <Route element={<PrivateLayout />}>
              <Route element={<RequireRole roles={["insured"]} />}>
                <Route path="/asegurado" element={<InsuredHomePage />} />
              </Route>
              <Route element={<RequireRole roles={["insurer_manager"]} />}>
                <Route path="/aseguradora" element={<InsurerHomePage />} />
              </Route>
              <Route element={<RequireRole roles={["platform_admin"]} />}>
                <Route path="/admin" element={<AdminHomePage />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return built;
}

const PORTAL_TITLES: Record<UserRole, string> = {
  insured: "Su espacio de asegurado",
  insurer_manager: "Portal de aseguradora",
  platform_admin: "Administración de la plataforma",
};

describe("roleHome", () => {
  it("asigna un portal por rol oficial y nunca un portal ante roles desconocidos", () => {
    expect(roleHome("insured")).toBe("/asegurado");
    expect(roleHome("insurer_manager")).toBe("/aseguradora");
    expect(roleHome("platform_admin")).toBe("/admin");
    expect(roleHome("broker")).toBe("/mi-cuenta");
    expect(roleHome("toString")).toBe("/mi-cuenta");
    expect(roleHome(undefined)).toBe("/mi-cuenta");
  });
});

describe("redirección por rol", () => {
  it.each<UserRole>(["insured", "insurer_manager", "platform_admin"])(
    "/inicio lleva a %s a su portal",
    async (role) => {
      renderAs(role, "/inicio");
      expect(
        await screen.findByRole("heading", { name: PORTAL_TITLES[role] }),
      ).toBeInTheDocument();
    },
  );

  it("sin sesión, un portal redirige a la pantalla de acceso", async () => {
    renderAs(null, "/admin");
    expect(await screen.findByText("Pantalla de acceso")).toBeInTheDocument();
    expect(
      screen.queryByText(PORTAL_TITLES.platform_admin),
    ).not.toBeInTheDocument();
  });
});

describe("acceso no autorizado", () => {
  it.each<[UserRole, string]>([
    ["insured", "/admin"],
    ["insured", "/aseguradora"],
    ["insurer_manager", "/admin"],
    ["insurer_manager", "/asegurado"],
    ["platform_admin", "/asegurado"],
    ["platform_admin", "/aseguradora"],
  ])(
    "%s en %s ve acceso no autorizado sin contenido ajeno",
    async (role, path) => {
      renderAs(role, path);
      expect(
        await screen.findByRole("heading", { name: "Acceso no autorizado" }),
      ).toBeInTheDocument();
      for (const title of Object.values(PORTAL_TITLES))
        expect(screen.queryByText(title)).not.toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Ir a mi inicio" }),
      ).toHaveAttribute("href", roleHome(role));
    },
  );
});

describe("portales", () => {
  it.each<[UserRole, string, string, string]>([
    ["insured", "SegurIA", "Portal del asegurado", "Asegurado"],
    [
      "insurer_manager",
      "SegurIA Business",
      "Portal de la aseguradora",
      "Administrador de aseguradora",
    ],
    [
      "platform_admin",
      "SegurIA Administración",
      "Portal interno del proveedor tecnológico",
      "Administrador de SegurIA",
    ],
  ])(
    "%s ve la identidad y la denominación de su portal",
    async (role, name, descriptor, label) => {
      renderAs(role, "/inicio");
      const banner = await screen.findByRole("banner");
      expect(within(banner).getByText(name)).toBeInTheDocument();
      expect(within(banner).getByText(descriptor)).toBeInTheDocument();
      expect(within(banner).getByText(label)).toBeInTheDocument();
      expect(document.title).toBe(name);
    },
  );

  it("el administrador de aseguradora ve su aseguradora leída de /me", async () => {
    const built = renderAs("insurer_manager", "/aseguradora");
    built.api.getMe.mockResolvedValue({
      user: {
        ...identity,
        role: "insurer_manager",
        organization: {
          id: "o-1",
          name: "Aseguradora Sintética",
          isActive: true,
        },
      },
    });
    expect(
      await screen.findByText("Aseguradora Sintética"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /No tiene acceso a pólizas, documentos ni datos privados/,
      ),
    ).toBeInTheDocument();
  });

  it("administrador de aseguradora sin aseguradora activa: aviso; error de red: reintento", async () => {
    const built = renderAs("insurer_manager", "/aseguradora");
    built.api.getMe.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    const retry = await screen.findByRole("button", { name: "Reintentar" });
    built.api.getMe.mockResolvedValue({
      user: { ...identity, role: "insurer_manager", organization: null },
    });
    await userEvent.setup().click(retry);
    expect(
      await screen.findByText(/no está asociada a una aseguradora activa/),
    ).toBeInTheDocument();
  });

  it("la navegación muestra rol y permite cerrar sesión", async () => {
    const built = renderAs("platform_admin", "/admin");
    await screen.findByRole("heading", { name: PORTAL_TITLES.platform_admin });
    const nav = screen.getByRole("navigation", { name: "Navegación privada" });
    expect(nav).toHaveTextContent("Inicio");
    expect(nav).toHaveTextContent("Mi cuenta");
    expect(screen.getByText("Administrador de SegurIA")).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(built.api.logout).toHaveBeenCalled());
    expect(await screen.findByText("Pantalla de acceso")).toBeInTheDocument();
  });
});
