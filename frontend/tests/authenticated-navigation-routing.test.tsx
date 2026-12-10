import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import { roleHome } from "../src/auth/roleHome";
import { AppRoutes } from "../src/routes/AppRoutes";
import type { UserRole } from "../src/types/auth";
import { build, identity, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const roles: Array<{
  role: UserRole;
  email: string;
  heading: RegExp;
  module: string;
}> = [
  {
    role: "insured",
    email: "asegurado.a@example.test",
    heading: /Mi resumen/,
    module: "Analizar mi póliza",
  },
  {
    role: "insurer_manager",
    email: "gestor.a@example.test",
    heading: /SegurIA Business/,
    module: "Productos y planes",
  },
  {
    role: "platform_admin",
    email: "admin.plataforma@example.test",
    heading: /Administración (de la plataforma|del sistema)/,
    module: "Base de conocimiento",
  },
];

describe("navegación autenticada con el árbol real de rutas", () => {
  it.each(roles)(
    "$role inicia en su panel y conserva sesión entre la cuenta y el inicio público",
    async ({ role, email, heading, module }) => {
      const user = userEvent.setup();
      const built = build();
      built.api.login.mockImplementation(async () =>
        session({
          user: { id: "u-synthetic", fullName: "Persona Sintética", role },
        }),
      );
      built.api.getMe.mockResolvedValue({
        user: { ...identity, email, role },
      });

      render(
        <AuthProvider coordinator={built.coordinator}>
          <MemoryRouter initialEntries={["/iniciar-sesion"]}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>,
      );

      await user.type(screen.getByLabelText("Correo electrónico"), email);
      await user.type(
        screen.getByLabelText("Contraseña"),
        "clave sintética de prueba",
      );
      await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument();

      const privateNav = screen.getByRole("navigation", {
        name: "Navegación privada",
      });
      expect(privateNav).toHaveTextContent(module);
      expect(privateNav).toHaveTextContent("Mi cuenta");
      expect(privateNav).not.toHaveTextContent("Inicio público");
      expect(
        screen.queryByRole("link", { name: "Inicio público" }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole("link", { name: "Mi cuenta" }));
      expect(
        await screen.findByRole("heading", { name: /Le damos la bienvenida/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("navigation", { name: "Navegación privada" }),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole("link", { name: "Inicio", exact: true }),
      );
      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
      expect(
        await screen.findByRole("button", { name: "Iniciar sesión" }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("link", { name: /Volver al inicio/ }));
      expect(
        await screen.findByRole("link", { name: "Inicio de sesión" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Ir a mi panel" }),
      ).not.toBeInTheDocument();
      expect(built.api.login).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    { role: "insured" as const, path: "/admin" },
    { role: "insurer_manager" as const, path: "/asegurado" },
    { role: "platform_admin" as const, path: "/aseguradora" },
  ])(
    "rechaza $role en la ruta ajena $path y ofrece su propio panel",
    async ({ role, path }) => {
      const built = build();
      built.api.refreshSession.mockImplementation(async () =>
        session({
          user: { id: "u-synthetic", fullName: "Persona Sintética", role },
        }),
      );
      render(
        <AuthProvider coordinator={built.coordinator}>
          <MemoryRouter initialEntries={[path]}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>,
      );

      expect(
        await screen.findByRole("heading", { name: "Acceso no autorizado" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Ir a mi inicio" }),
      ).toHaveAttribute("href", roleHome(role));
    },
  );
});
