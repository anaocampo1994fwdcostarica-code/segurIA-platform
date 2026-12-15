// M12: servicio, bandeja, preferencias, ruta por rol y resumen del panel (datos sintéticos).
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import NotificationBell from "../src/components/private/NotificationBell";
import { NotificationsProvider } from "../src/components/private/NotificationsProvider";
import { AuthProvider } from "../src/auth/AuthContext";
import RequireAuth from "../src/auth/RequireAuth";
import RequireRole from "../src/auth/RequireRole";
import { AuthContext } from "../src/auth/useAuth";
import UnreadNotifications from "../src/components/notifications/UnreadNotifications";
import NotificationItem from "../src/components/notifications/NotificationItem";
import PrivateLayout from "../src/components/private/PrivateLayout";
import NotificationsPage from "../src/pages/private/NotificationsPage";
import {
  getNotificationPreferences,
  listNotifications,
  markNotificationRead,
  setNotificationPreference,
  type AppNotification,
} from "../src/services/notificationService";
import type { UserRole } from "../src/types/auth";
import { build, deferred, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const fetchMock = jest.fn();

const unread: AppNotification = {
  id: "n-1",
  type: "claim_deadline",
  title: "Plazo próximo en un trámite",
  body: "Tiene un plazo próximo en uno de sus trámites.",
  readAt: null,
  createdAt: "2026-12-07T12:00:00.000Z",
};
const read: AppNotification = {
  ...unread,
  id: "n-2",
  type: "policy_renewal",
  title: "Renovación próxima",
  readAt: "2026-12-06T12:00:00.000Z",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const failure = () => reply({ error: "ERR", message: "secreto" }, 500);

type Handler = () => Response | Promise<Response>;
/** API simulada por "MÉTODO ruta"; cada prueba reemplaza lo que necesita. */
function mockApi(overrides: Record<string, Handler> = {}) {
  const handlers: Record<string, Handler> = {
    "GET /api/notifications": () => reply({ notifications: [unread, read] }),
    "GET /api/notifications/preferences": () => reply({ preferences: [] }),
    ...overrides,
  };
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${url}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`Petición no esperada: ${key}`);
    return handler();
  });
}

function renderPage() {
  const value = {
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as never;
});

describe("notificationService", () => {
  it("usa las rutas del contrato con Bearer y solo GET/POST", async () => {
    fetchMock.mockImplementation(async () => reply({}));
    await listNotifications("t");
    await markNotificationRead("t", "a/b");
    await getNotificationPreferences("t");
    await setNotificationPreference("t", {
      type: "policy_processed",
      emailEnabled: true,
    });
    expect(
      fetchMock.mock.calls.map(([url, init]) => [init.method, url, init.body]),
    ).toEqual([
      ["GET", "/api/notifications", undefined],
      ["POST", "/api/notifications/a%2Fb/read", undefined],
      ["GET", "/api/notifications/preferences", undefined],
      [
        "POST",
        "/api/notifications/preferences",
        JSON.stringify({ type: "policy_processed", emailEnabled: true }),
      ],
    ]);
    for (const [, init] of fetchMock.mock.calls)
      expect(init.headers.Authorization).toBe("Bearer t");
  });
});

describe("bandeja", () => {
  it("muestra el nombre funcional y técnico en el aviso de lectura de póliza", () => {
    render(
      <MemoryRouter>
        <NotificationItem
          notification={{ ...unread, type: "policy_processed" }}
          pending={false}
          busy={false}
          onMarkRead={jest.fn()}
          onOpen={jest.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Analizar mi póliza")).toBeInTheDocument();
    expect(screen.getByText("Agente: PolicyReader")).toBeInTheDocument();
  });

  it("distingue con texto las leídas y marca una como leída con anuncio y foco", async () => {
    const pending = deferred<Response>();
    mockApi({ "POST /api/notifications/n-1/read": () => pending.promise });
    const user = userEvent.setup();
    renderPage();
    expect(
      screen.getByRole("status", { name: "Cargando notificaciones" }),
    ).toBeInTheDocument();
    const heading = await screen.findByRole("heading", { name: unread.title });
    const item = within(heading.closest("li")!);
    expect(item.getByText("Sin leer")).toBeInTheDocument();
    expect(item.getByText("Seguimiento de reembolsos")).toBeInTheDocument();
    expect(screen.getByText("Leída")).toBeInTheDocument();

    const button = screen.getByRole("button", { name: "Marcar como leída" });
    expect(button.getAttribute("aria-describedby")).toContain(heading.id);
    await user.click(button);
    expect(button).toHaveTextContent("Marcando…");
    await user.click(button);
    pending.resolve(
      reply({ notification: { ...unread, readAt: unread.createdAt } }),
    );

    expect(
      await screen.findByText("Notificación marcada como leída."),
    ).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(screen.getAllByText("Leída")).toHaveLength(2);
    expect(screen.queryByText("Sin leer")).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([url]) => url.endsWith("/read")),
    ).toHaveLength(1);
  });

  it("marca todas como leídas, recarga y retira la acción", async () => {
    let done = false;
    mockApi({
      "GET /api/notifications": () =>
        reply({
          notifications: done
            ? [{ ...unread, readAt: unread.createdAt }, read]
            : [unread, read],
        }),
      "POST /api/notifications/read-all": () => {
        done = true;
        return reply({ updated: 1 });
      },
    });
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Marcar todas como leídas" }),
    );
    expect(
      await screen.findByText(
        "Todas las notificaciones se marcaron como leídas.",
      ),
    ).toBeInTheDocument();
    expect(await screen.findAllByText("Leída")).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Marcar todas como leídas" }),
    ).not.toBeInTheDocument();
  });

  it("si marcar todas falla, informa y conserva las pendientes", async () => {
    mockApi({ "POST /api/notifications/read-all": failure });
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Marcar todas como leídas" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudieron marcar las notificaciones como leídas.",
    );
    expect(screen.getByText("Sin leer")).toBeInTheDocument();
  });

  it("si marcar falla, informa sin texto del servidor y conserva el estado", async () => {
    mockApi({ "POST /api/notifications/n-1/read": failure });
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Marcar como leída" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo marcar la notificación como leída.",
    );
    expect(screen.getByText("Sin leer")).toBeInTheDocument();
    expect(screen.queryByText("secreto")).not.toBeInTheDocument();
  });

  it("muestra el error de carga, reintenta y llega al estado vacío", async () => {
    let attempts = 0;
    mockApi({
      "GET /api/notifications": () =>
        (attempts += 1) === 1 ? failure() : reply({ notifications: [] }),
    });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar sus notificaciones.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText("No tiene notificaciones por ahora."),
    ).toBeInTheDocument();
  });

  it("conserva la lista si la actualización falla y avisa del límite de 50", async () => {
    const many = Array.from({ length: 50 }, (_, index) => ({
      ...read,
      id: `m-${index}`,
    }));
    let attempts = 0;
    mockApi({
      "GET /api/notifications": () =>
        (attempts += 1) === 1 ? reply({ notifications: many }) : failure(),
    });
    renderPage();
    expect(
      await screen.findByText(/las 50 notificaciones más recientes/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar sus notificaciones.",
    );
    expect(screen.getAllByText("Leída")).toHaveLength(50);
  });
});

describe("enlaces y sincronía", () => {
  it("enlaza el título solo con destino y lo marca como leído al abrirlo", async () => {
    mockApi({
      "GET /api/notifications": () =>
        reply({
          notifications: [{ ...unread, href: "/asegurado/reembolsos" }, read],
        }),
      "POST /api/notifications/n-1/read": () =>
        reply({ notification: { ...unread, readAt: unread.createdAt } }),
    });
    renderPage();
    const link = await screen.findByRole("link", { name: unread.title });
    expect(link).toHaveAttribute("href", "/asegurado/reembolsos");
    expect(screen.queryByRole("link", { name: read.title })).toBeNull();
    await userEvent.click(link);
    expect(
      fetchMock.mock.calls.filter(([url]) => url.endsWith("/n-1/read")),
    ).toHaveLength(1);
  });

  it("marcar en la campanita actualiza la bandeja abierta y viceversa", async () => {
    const second = { ...unread, id: "n-3", title: "Segundo aviso" };
    const done = new Set<string>();
    const mark = (item: AppNotification) => () => {
      done.add(item.id);
      return reply({ notification: { ...item, readAt: item.createdAt } });
    };
    mockApi({
      "GET /api/notifications": () =>
        reply({
          notifications: [unread, second].map((item) =>
            done.has(item.id) ? { ...item, readAt: item.createdAt } : item,
          ),
        }),
      "POST /api/notifications/n-1/read": mark(unread),
      "POST /api/notifications/n-3/read": mark(second),
    });
    const value = {
      authorized: async <T,>(operation: (token: string) => Promise<T>) =>
        operation("synthetic-token"),
    };
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={value as never}>
        <MemoryRouter>
          <NotificationsProvider enabled>
            <NotificationBell />
            <NotificationsPage />
          </NotificationsProvider>
        </MemoryRouter>
      </AuthContext.Provider>,
    );
    await screen.findByRole("heading", { name: unread.title });
    await user.click(
      await screen.findByRole("button", { name: "Notificaciones: 2 sin leer" }),
    );
    const panel = within(
      screen.getByRole("region", { name: "Notificaciones recientes" }),
    );
    await user.click(
      panel.getAllByRole("button", { name: "Marcar como leída" })[0]!,
    );
    // Campanita -> bandeja.
    const inboxItem = (title: string) =>
      screen.getByRole("heading", { name: title }).closest("li")!;
    expect(
      await within(inboxItem(unread.title)).findByText("Leída"),
    ).toBeInTheDocument();
    // Bandeja -> campanita.
    await user.click(
      within(inboxItem(second.title)).getByRole("button", {
        name: "Marcar como leída",
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Notificaciones" }),
    ).toBeInTheDocument();
  });
});

describe("preferencias de correo", () => {
  const box = (name: string) => screen.findByRole("checkbox", { name });

  it("aparecen apagadas, advierten que no hay envío y guardan el cambio", async () => {
    mockApi({
      "POST /api/notifications/preferences": () =>
        reply({
          preferences: [{ type: "claim_deadline", emailEnabled: true }],
        }),
    });
    renderPage();
    const deadline = await box("Seguimiento de reembolsos");
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    for (const checkbox of screen.getAllByRole("checkbox"))
      expect(checkbox).not.toBeChecked();
    expect(
      screen.getByText("El correo puede estar deshabilitado en este entorno"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/nunca incluyen datos de salud, montos ni/),
    ).toBeInTheDocument();
    await userEvent.click(deadline);
    expect(
      await screen.findByText(
        "Preferencia guardada: correo de Seguimiento de reembolsos activado.",
      ),
    ).toBeInTheDocument();
    expect(deadline).toBeChecked();
  });

  it("evita envíos dobles y no cambia nada si el guardado falla", async () => {
    const pending = deferred<Response>();
    mockApi({
      "GET /api/notifications/preferences": () =>
        reply({
          preferences: [{ type: "policy_renewal", emailEnabled: true }],
        }),
      "POST /api/notifications/preferences": () => pending.promise,
    });
    renderPage();
    const renewal = await box("Vencimiento de póliza");
    expect(renewal).toBeChecked();
    await userEvent.click(renewal);
    await userEvent.click(renewal);
    pending.resolve(failure());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo guardar la preferencia.",
    );
    expect(renewal).toBeChecked();
    expect(
      fetchMock.mock.calls.filter(([, init]) => init.method === "POST"),
    ).toHaveLength(1);
  });

  it("anuncia la desactivación", async () => {
    mockApi({
      "GET /api/notifications/preferences": () =>
        reply({
          preferences: [{ type: "policy_processed", emailEnabled: true }],
        }),
      "POST /api/notifications/preferences": () => reply({ preferences: [] }),
    });
    renderPage();
    const processed = await box("Lectura de póliza");
    await userEvent.click(processed);
    expect(
      await screen.findByText(/Lectura de póliza desactivado\./),
    ).toBeInTheDocument();
    expect(processed).not.toBeChecked();
  });

  it("si no cargan, muestra error con reintento y no inventa casillas", async () => {
    mockApi({ "GET /api/notifications/preferences": failure });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar sus preferencias de correo.",
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    mockApi();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await box("Lectura de póliza")).not.toBeChecked();
  });
});

describe("ruta y rol", () => {
  function renderAs(role: UserRole) {
    const built = build();
    built.api.refreshSession.mockImplementation(async () =>
      session({ user: { id: "u-1", fullName: "Persona Sintética", role } }),
    );
    render(
      <AuthProvider coordinator={built.coordinator}>
        <MemoryRouter initialEntries={["/asegurado/notificaciones"]}>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route element={<PrivateLayout />}>
                <Route element={<RequireRole roles={["insured"]} />}>
                  <Route
                    path="/asegurado/notificaciones"
                    element={<NotificationsPage />}
                  />
                </Route>
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
  }

  it("el asegurado ve la página, su enlace activo y un solo main", async () => {
    mockApi();
    renderAs("insured");
    expect(
      await screen.findByRole("heading", { name: "Notificaciones" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Notificaciones/ }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it.each<UserRole>(["insurer_manager", "platform_admin"])(
    "%s no accede, no ve el enlace y no consulta la API",
    async (role) => {
      renderAs(role);
      expect(
        await screen.findByRole("heading", { name: "Acceso no autorizado" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Notificaciones" }),
      ).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe("resumen del panel", () => {
  const renderSummary = (
    available: boolean,
    items: AppNotification[],
    reason = "",
  ) =>
    render(
      <MemoryRouter>
        <UnreadNotifications notifications={{ available, items, reason }} />
      </MemoryRouter>,
    );

  it("lista las sin leer y enlaza a la página", () => {
    renderSummary(true, [unread]);
    expect(screen.getByText(unread.title)).toBeInTheDocument();
    expect(screen.getByText(/Seguimiento de reembolsos ·/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver notificaciones" }),
    ).toHaveAttribute("href", "/asegurado/notificaciones");
  });

  it("muestra el estado vacío", () => {
    renderSummary(true, []);
    expect(
      screen.getByText("No tiene notificaciones sin leer."),
    ).toBeInTheDocument();
  });

  it("explica por qué no está disponible", () => {
    renderSummary(false, [], "No disponible.");
    expect(screen.getByRole("status")).toHaveTextContent("No disponible.");
  });
});

describe("estado del correo (RF-14)", () => {
  const withDelivery = (
    id: string,
    status: string,
    reason: string | null = null,
  ) => ({
    ...unread,
    id,
    title: `Aviso ${id}`,
    emailDelivery: { status, reason, updatedAt: null },
  });

  it.each([
    ["pending", null, "Correo: Pendiente"],
    [
      "accepted",
      null,
      "Correo: Aceptado por el proveedor (entrega sin confirmar)",
    ],
    ["delivered", null, "Correo: Entrega confirmada"],
    ["failed", null, "Correo: Fallido"],
    ["unknown", null, "Correo: Estado desconocido"],
    ["not_sent", null, "Correo: No enviado"],
    ["not_sent", "not_requested", "no se solicitó correo"],
    ["not_sent", "provider_disabled", "está deshabilitado"],
    ["not_sent", "simulated", "envío simulado"],
    ["not_sent", "preference_off", "preferencia de correo está desactivada"],
    ["not_sent", "not_eligible", "no cumple las condiciones"],
  ])("muestra %s (%s)", async (status, reason, text) => {
    mockApi({
      "GET /api/notifications": () =>
        reply({ notifications: [withDelivery("e-1", status, reason)] }),
    });
    renderPage();
    expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
  });

  it("marcar como leída conserva el estado del correo", async () => {
    const item = withDelivery("n-1", "delivered");
    item.emailDelivery.updatedAt = "2026-12-07T12:05:00.000Z" as never;
    mockApi({
      "GET /api/notifications": () => reply({ notifications: [item] }),
      // Aun si la respuesta omitiera el campo, no se pierde.
      "POST /api/notifications/n-1/read": () =>
        reply({
          notification: {
            ...unread,
            title: item.title,
            readAt: item.createdAt,
          },
        }),
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Marcar como leída" }),
    );
    await screen.findByText("Notificación marcada como leída.");
    expect(screen.getByText(/Entrega confirmada/)).toBeInTheDocument();
  });
});
