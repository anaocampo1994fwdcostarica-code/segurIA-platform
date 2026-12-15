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
const agentsButton = () =>
  within(nav()).getByRole("button", { name: "Agentes IA" });

test("Agentes IA se despliega con el catálogo y los ocho agentes, y Escape lo pliega", async () => {
  const actor = userEvent.setup();
  await renderShell("insured");
  expect(agentsButton()).toHaveAttribute("aria-expanded", "false");
  expect(
    within(nav()).queryByRole("link", { name: /CoverageAI/ }),
  ).not.toBeInTheDocument();

  await actor.click(agentsButton());
  expect(agentsButton()).toHaveAttribute("aria-expanded", "true");
  const list = document.getElementById(
    agentsButton().getAttribute("aria-controls")!,
  )!;
  const links = within(list).getAllByRole("link");
  // Nombre comprensible en español y, como texto secundario, el nombre técnico (enmienda 2).
  expect(links.map((link) => link.textContent)).toEqual([
    "Catálogo de agentes",
    "Analizar mi pólizaPolicyReader",
    "CoberturasCoverageAI",
    "ExclusionesExclusionAI",
    "Estimar costosCostAdvisor",
    "Orientar trámitesClaimAssistant",
    "Revisar documentosDocumentCheck",
    "Mis finanzasFinancialInsights",
    "SeguroChat",
  ]);
  expect(links[1].querySelector(".sidebar-item__hint")).toHaveTextContent(
    "PolicyReader",
  );
  for (const link of links.slice(1, -1))
    expect(link.getAttribute("href")).toMatch(/^\/asegurado\/agentes\/\w+$/);

  act(() => links[2].focus());
  await actor.keyboard("{Escape}");
  expect(agentsButton()).toHaveAttribute("aria-expanded", "false");
  expect(agentsButton()).toHaveFocus();
  // Ya plegado, Escape no hace nada; el botón lo vuelve a abrir y cerrar.
  await actor.keyboard("{Escape}{Enter}");
  expect(agentsButton()).toHaveAttribute("aria-expanded", "true");
  await actor.click(agentsButton());
  expect(agentsButton()).toHaveAttribute("aria-expanded", "false");
});

test("en una ruta de agentes el grupo aparece abierto y marca la página", async () => {
  await renderShell("insured", "/asegurado/agentes/coverage_ai");
  expect(agentsButton()).toHaveAttribute("aria-expanded", "true");
  expect(agentsButton()).toHaveClass("sidebar-item--section");
  expect(
    within(nav()).getByRole("link", { name: /CoverageAI/ }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    within(nav()).getByRole("link", { name: "Catálogo de agentes" }),
  ).not.toHaveAttribute("aria-current");
});

test("el grupo se pliega al salir de la sección", async () => {
  const actor = userEvent.setup();
  await renderShell("insured", "/asegurado/agentes");
  await actor.click(within(nav()).getByRole("link", { name: "Inicio" }));
  expect(agentsButton()).toHaveAttribute("aria-expanded", "false");
});

test("con el menú contraído Agentes IA es un enlace al catálogo", async () => {
  const actor = userEvent.setup();
  await renderShell("insured");
  await actor.click(screen.getByRole("button", { name: "Contraer menú" }));
  expect(
    within(nav()).getByRole("link", { name: "Agentes IA" }),
  ).toHaveAttribute("href", "/asegurado/agentes");
  expect(
    within(nav()).queryByRole("button", { name: "Agentes IA" }),
  ).not.toBeInTheDocument();
});

test("en móvil, Escape pliega primero el grupo y después cierra el panel", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  await renderShell("insured");
  await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
  await actor.click(agentsButton());
  await actor.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(agentsButton()).toHaveAttribute("aria-expanded", "false");
  await actor.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("el asegurado ve la campanita sin enlace lateral de Notificaciones", async () => {
  await renderShell("insured");
  expect(
    await screen.findByRole("button", { name: /Notificaciones: 1 sin leer/ }),
  ).toBeInTheDocument();
  expect(
    within(nav()).queryByRole("link", { name: /Notificaciones/ }),
  ).not.toBeInTheDocument();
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

test("SeguroChat figura en Agentes IA y como acceso directo en Orientación; ambos marcan la pantalla actual", async () => {
  await renderShell("insured", "/asegurado/copilot");
  expect(agentsButton()).toHaveAttribute("aria-expanded", "true");
  const links = within(nav()).getAllByRole("link", { name: /SeguroChat/ });
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link).toHaveAttribute("href", "/asegurado/copilot");
    expect(link).toHaveAttribute("aria-current", "page");
  }
});
