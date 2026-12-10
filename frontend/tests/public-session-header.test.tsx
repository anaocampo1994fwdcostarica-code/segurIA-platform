// Cabecera de la landing con y sin sesión, accesibilidad única por pantalla y enlace de
// Mi perfil a Seguridad y privacidad. Árbol real de rutas con API de sesión simulada.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import { SESSION_HINT_KEY } from "../src/auth/sessionHint";
import { AppRoutes } from "../src/routes/AppRoutes";
import type { UserRole } from "../src/types/auth";
import {
  build,
  deferred,
  httpError,
  identity,
  session,
  transportError,
} from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

type Built = ReturnType<typeof build>;

function renderApp(path: string, built: Built = build()) {
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
  return built;
}

function as(role: UserRole): Built {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({
      user: { id: "u-1", fullName: "Persona Sintética", role },
    }),
  );
  built.api.getMe.mockResolvedValue({ user: { ...identity, role } });
  return built;
}

const access = () => screen.getByRole("group", { name: "Acceso de usuarios" });
const guestLinks = () => [
  screen.queryByRole("link", { name: "Inicio de sesión" }),
  screen.queryByRole("link", { name: "Registrarse" }),
];

beforeEach(() => {
  window.localStorage.clear();
  globalThis.fetch = jest.fn(() => Promise.reject(new Error("sin red")));
});

describe("landing según la sesión", () => {
  it("sin sesión ofrece entrar o registrarse y no llama al servidor", () => {
    const built = renderApp("/");
    for (const link of guestLinks()) expect(link).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Ir a mi panel" }),
    ).not.toBeInTheDocument();
    expect(built.api.getCsrfToken).not.toHaveBeenCalled();
    expect(built.api.refreshSession).not.toHaveBeenCalled();
  });

  it("al restaurar no muestra los accesos de visitante ni por un instante", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const built = as("insurer_manager");
    const pending = deferred<{ csrfToken: string }>();
    built.api.getCsrfToken.mockReturnValue(pending.promise);
    renderApp("/", built);
    expect(access()).toHaveTextContent("Comprobando su sesión…");
    expect(guestLinks()).toEqual([null, null]);

    pending.resolve({ csrfToken: "csrf-shared" });
    expect(
      await screen.findByRole("link", { name: "Ir a mi panel" }),
    ).toHaveAttribute("href", "/aseguradora");
    expect(
      within(access()).getByRole("link", { name: "Mi cuenta" }),
    ).toHaveAttribute("href", "/mi-cuenta");
    expect(
      within(access()).getByRole("button", { name: "Cerrar sesión" }),
    ).toBeInTheDocument();
    expect(guestLinks()).toEqual([null, null]);
    expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(built.api.refreshSession).toHaveBeenCalledTimes(1);
    expect(built.api.login).not.toHaveBeenCalled();
  });

  it("con indicio pero sin sesión válida vuelve a visitante y lo olvida", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const built = build();
    built.api.getCsrfToken.mockRejectedValue(httpError(401));
    renderApp("/", built);
    expect(
      await screen.findByRole("link", { name: "Inicio de sesión" }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });

  it("si no puede confirmarse (límite de solicitudes) no pide iniciar sesión", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const built = build();
    built.api.getCsrfToken.mockRejectedValue(httpError(429));
    renderApp("/", built);
    expect(
      await screen.findByRole("link", { name: "Ir a mi panel" }),
    ).toHaveAttribute("href", "/inicio");
    expect(guestLinks()).toEqual([null, null]);
    expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("cerrar sesión desde la landing la revoca y muestra los accesos de visitante", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const built = renderApp("/", as("insured"));
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    expect(await screen.findByText("Su sesión se cerró.")).toHaveFocus();
    expect(built.api.logout).toHaveBeenCalledTimes(1);
    for (const link of guestLinks()) expect(link).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Ir a mi panel" }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });

  it("si el servidor no confirma el cierre, lo informa y permite reintentar", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const built = as("insured");
    built.api.logout.mockRejectedValueOnce(transportError("network"));
    renderApp("/", built);
    const actor = userEvent.setup();
    await actor.click(
      await screen.findByRole("button", { name: "Cerrar sesión" }),
    );
    await actor.click(
      await screen.findByRole("button", {
        name: "Reintentar el cierre de sesión",
      }),
    );
    expect(await screen.findByText("Su sesión se cerró.")).toBeInTheDocument();
    expect(built.api.logout).toHaveBeenCalledTimes(2);
  });
});

describe("accesibilidad exactamente una vez", () => {
  const once = () => {
    expect(
      screen.getAllByRole("button", { name: "Abrir menú de accesibilidad" }),
    ).toHaveLength(1);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  };

  it.each([
    "/",
    "/system-status",
    "/seguros/medico",
    "/soluciones-empresariales",
    "/registro",
    "/verificar-correo",
    "/iniciar-sesion",
    "/recuperar-contrasena",
    "/restablecer-contrasena",
    "/cuenta-eliminada",
    "/no-existe",
  ])("pantalla pública %s", (path) => {
    renderApp(path);
    once();
  });

  it.each<[UserRole, string]>([
    ["insured", "/asegurado"],
    ["insured", "/mi-cuenta"],
    ["insured", "/asegurado/asistencia"],
    ["insured", "/cuenta/eliminar"],
    ["insured", "/admin"],
    ["insurer_manager", "/aseguradora"],
    ["insurer_manager", "/mi-cuenta"],
    ["platform_admin", "/admin"],
    ["platform_admin", "/admin/perfil"],
  ])("portal de %s en %s", async (role, path) => {
    renderApp(path, as(role));
    await screen.findByRole("navigation", { name: "Navegación privada" });
    once();
  });
});

describe("Mi perfil: Seguridad y privacidad", () => {
  it.each<[UserRole, string]>([
    ["insured", "/asegurado/perfil"],
    ["insurer_manager", "/aseguradora/perfil"],
    ["platform_admin", "/admin/perfil"],
  ])("%s llega a la sección de Mi cuenta con el foco", async (role, path) => {
    renderApp(path, as(role));
    await userEvent.setup().click(
      await screen.findByRole("link", {
        name: "Ir a Seguridad y privacidad",
      }),
    );
    const section = await screen.findByRole("region", {
      name: "Seguridad y privacidad",
    });
    expect(section).toHaveAttribute("id", "seguridad-privacidad");
    expect(section).toHaveFocus();
  });
});
