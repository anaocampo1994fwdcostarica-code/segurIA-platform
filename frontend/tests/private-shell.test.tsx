// MenÃº lateral de los portales privados: mÃ³dulos por rol, contraer y panel mÃ³vil.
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
jest.mock("../src/services/notificationService", () => ({
  listNotifications: jest.fn().mockResolvedValue({
    notifications: [
      {
        id: "n1",
        title: "Aviso pendiente",
        body: "",
        readAt: null,
        createdAt: "2026-01-01",
        type: "policy_renewal",
      },
      {
        id: "n2",
        title: "Aviso leído",
        body: "",
        readAt: "2026-01-02",
        createdAt: "2026-01-01",
        type: "policy_renewal",
      },
    ],
  }),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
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
            <Route path="*" element={<p>Contenido de la pÃ¡gina</p>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return { ...view, api };
}

const nav = () =>
  screen.getByRole("navigation", { name: "Navegación privada" });
beforeEach(() => {
  window.localStorage.clear();
  setWidth(1366);
});
afterAll(() => setWidth(1024));

test.each<UserRole>(["insured", "insurer_manager", "platform_admin"])(
  "%s ve solo sus rutas privadas autorizadas",
  async (role) => {
    await renderShell(role);
    const routes: readonly string[] = ROLE_ROUTES[role];
    for (const link of within(nav()).getAllByRole("link")) {
      const href = link.getAttribute("href");
      if (href?.startsWith("/mi-cuenta")) continue;
      if (href?.includes("#")) {
        expect(href.split("#")[0]).toBe(
          role === "insurer_manager" ? "/aseguradora" : "/admin",
        );
      } else {
        expect(routes).toContain(href);
      }
    }
    expect(within(nav()).getAllByRole("link").length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Saltar al contenido principal" }),
    ).toHaveAttribute("href", "#contenido");
    expect(screen.getAllByRole("main")).toHaveLength(1);
  },
);
test("el asegurado ve Notificaciones con el conteo de la bandeja compartida", async () => {
  await renderShell("insured");
  const link = await screen.findByRole("link", { name: /Notificaciones/ });
  expect(link).toHaveAttribute("href", "/asegurado/notificaciones");
  expect(within(link).getByText("1")).toHaveAttribute(
    "aria-label",
    "1 sin leer",
  );
  expect(within(nav()).queryByRole("link", { name: /Notificaciones/ })).toBe(
    link,
  );
});
test("marca la secciÃ³n activa", async () => {
  await renderShell("insured", "/asegurado/polizas/abc");
  expect(
    screen.getByRole("link", { name: "Analizar mi póliza" }),
  ).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Inicio" })).not.toHaveAttribute(
    "aria-current",
  );
});

test("contrae el menÃº, conserva los nombres accesibles y recuerda la preferencia", async () => {
  const actor = userEvent.setup();
  const { container, unmount } = await renderShell("insurer_manager");
  const layout = () => container.querySelector(".private-layout");
  expect(layout()).not.toHaveClass("private-layout--collapsed");

  await actor.click(screen.getByRole("button", { name: "Contraer menú" }));
  expect(layout()).toHaveClass("private-layout--collapsed");
  expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("1");
  expect(
    screen.getByRole("link", { name: "Productos y planes" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Cerrar sesión" }),
  ).toBeInTheDocument();

  // Escape descarta la ayuda visible sin quitar el foco.
  const link = screen.getByRole("link", { name: "Productos y planes" });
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

test("en mÃ³vil abre un panel modal, atrapa el foco y Escape lo cierra", async () => {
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

test("en mÃ³vil, elegir un destino cierra el panel y lleva el foco al contenido", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  await renderShell("insured");
  await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
  await actor.click(screen.getByRole("link", { name: "Analizar mi póliza" }));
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
