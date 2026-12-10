// Menú lateral de los portales privados: módulos por rol, contraer y panel móvil.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import PrivateLayout from "../src/components/private/PrivateLayout";
import { SIDEBAR_STORAGE_KEY } from "../src/components/private/useSidebarCollapsed";
import { ROLE_ROUTES } from "../src/routes/roleRoutes";
import type { UserRole } from "../src/types/auth";
import { build, makeApi, session, user } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const setWidth = (width: number) =>
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });

async function renderShell(role: UserRole, path = "/inicio-prueba") {
  const api = makeApi();
  api.login.mockImplementation(async () =>
    session({ user: { ...user, role } }),
  );
  const { coordinator } = build({ api });
  await act(async () => {
    await coordinator.login("persona@example.test", "clave-sintetica-larga");
  });
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider coordinator={coordinator}>
        <Routes>
          <Route element={<PrivateLayout />}>
            <Route path="*" element={<p>Contenido de la página</p>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return { ...view, api };
}

const nav = () =>
  screen.getByRole("navigation", { name: "Navegación privada" });
const labels = () =>
  within(nav())
    .getAllByRole("link")
    .map((link) => link.textContent);

beforeEach(() => {
  window.localStorage.clear();
  setWidth(1366);
});
afterAll(() => setWidth(1024));

const ACCOUNT = ["Mi cuenta"];

test.each<[UserRole, string[]]>([
  [
    "insured",
    [
      "Inicio",
      "Mis pólizas",
      "Mis documentos",
      "Reembolsos",
      "Finanzas",
      "Asistencia",
      "Proveedores",
      "Asistente IA",
      "Conocimiento",
      "Privacidad",
    ],
  ],
  [
    "insurer_manager",
    [
      "Inicio",
      "Productos",
      "Proveedores",
      "Documentos",
      "Conocimiento",
      "Catálogos",
    ],
  ],
  ["platform_admin", ["Inicio", "Conocimiento", "Catálogos"]],
])(
  "%s ve solo sus módulos, cada uno con una ruta existente de su rol",
  async (role, modules) => {
    await renderShell(role);
    expect(labels()).toEqual([...modules, ...ACCOUNT]);
    const routes: readonly string[] = ROLE_ROUTES[role];
    for (const link of within(nav()).getAllByRole("link").slice(0, -1))
      expect(routes).toContain(link.getAttribute("href"));
    expect(
      screen.queryByRole("link", { name: /Eliminar/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Saltar al contenido principal" }),
    ).toHaveAttribute("href", "#contenido");
    expect(screen.getAllByRole("main")).toHaveLength(1);
  },
);

test("marca la sección activa", async () => {
  await renderShell("insured", "/asegurado/polizas/abc");
  expect(screen.getByRole("link", { name: "Mis pólizas" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: "Inicio" })).not.toHaveAttribute(
    "aria-current",
  );
});

test("contrae el menú, conserva los nombres accesibles y recuerda la preferencia", async () => {
  const actor = userEvent.setup();
  const { container, unmount } = await renderShell("insurer_manager");
  const layout = () => container.querySelector(".private-layout");
  expect(layout()).not.toHaveClass("private-layout--collapsed");

  await actor.click(screen.getByRole("button", { name: "Contraer menú" }));
  expect(layout()).toHaveClass("private-layout--collapsed");
  expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("1");
  expect(screen.getByRole("link", { name: "Productos" })).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Cerrar sesión" }),
  ).toBeInTheDocument();

  // Escape descarta la ayuda visible sin quitar el foco.
  const link = screen.getByRole("link", { name: "Productos" });
  act(() => link.focus());
  await actor.keyboard("{Escape}");
  expect(link).toHaveAttribute("data-tip-dismissed");
  expect(link).toHaveFocus();

  unmount();
  const again = await renderShell("insurer_manager");
  expect(again.container.querySelector(".private-layout")).toHaveClass(
    "private-layout--collapsed",
  );
  await actor.click(screen.getByRole("button", { name: "Expandir menú" }));
  expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("0");
});

test("en móvil abre un panel modal, atrapa el foco y Escape lo cierra", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  const { container } = await renderShell("insured");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Contraer menú" }),
  ).not.toBeInTheDocument();

  const opener = screen.getByRole("button", { name: "Abrir menú" });
  expect(opener).toHaveAttribute("aria-expanded", "false");
  await actor.click(opener);

  const dialog = screen.getByRole("dialog", { name: "Menú del portal" });
  const close = within(dialog).getByRole("button", { name: "Cerrar menú" });
  expect(close).toHaveFocus();
  expect(document.body.style.overflow).toBe("hidden");
  expect(container.querySelector(".private-column")).toHaveAttribute("inert");

  await actor.tab({ shift: true });
  expect(
    within(dialog).getByRole("button", { name: "Cerrar sesión" }),
  ).toHaveFocus();
  await actor.tab();
  expect(close).toHaveFocus();

  await actor.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
  expect(document.body.style.overflow).toBe("");
  expect(container.querySelector(".private-column")).not.toHaveAttribute(
    "inert",
  );
});

test("en móvil, elegir un destino cierra el panel y lleva el foco al contenido", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  await renderShell("insured");
  await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
  await actor.click(screen.getByRole("link", { name: "Mis pólizas" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveFocus();
  expect(document.body.style.overflow).toBe("");
});

test("al ampliar la ventana el panel abierto se descarta", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  await renderShell("platform_admin");
  await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
  act(() => {
    setWidth(1280);
    window.dispatchEvent(new Event("resize"));
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(document.body.style.overflow).toBe("");
  expect(
    screen.getByRole("button", { name: "Contraer menú" }),
  ).toBeInTheDocument();
});
