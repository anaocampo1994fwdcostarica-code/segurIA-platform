import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import NotificationBell from "../src/components/private/NotificationBell";
import { NotificationsProvider } from "../src/components/private/NotificationsProvider";
import * as service from "../src/services/notificationService";

jest.mock("../src/config", () => ({ API_BASE_URL: "", API_TIMEOUT_MS: 1000 }));
jest.mock("../src/services/notificationService");
beforeEach(() => jest.resetAllMocks());
const authorized = async <T,>(operation: (token: string) => Promise<T>) =>
  operation("synthetic-token");
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => ({ authorized }) }));

test("consulta avisos propios, presenta el contador real y lo actualiza al marcar", async () => {
  const user = userEvent.setup();
  const item = {
    id: "n1",
    title: "Aviso de prueba",
    body: "Plazo registrado",
    createdAt: "2026-12-09T12:00:00Z",
    readAt: null,
    type: "claim_deadline" as const,
  };
  jest
    .mocked(service.listNotifications)
    // Carga inicial y recarga al abrir; después, ya leída.
    .mockResolvedValueOnce({ notifications: [item] })
    .mockResolvedValueOnce({ notifications: [item] })
    .mockResolvedValue({
      notifications: [{ ...item, readAt: "2026-12-09T13:00:00Z" }],
    });
  jest.mocked(service.markNotificationRead).mockResolvedValue({
    notification: { ...item, readAt: "2026-12-09T13:00:00Z" },
  });
  render(
    <MemoryRouter>
      <NotificationsProvider enabled>
        <NotificationBell />
      </NotificationsProvider>
    </MemoryRouter>,
  );
  await user.click(
    await screen.findByRole("button", { name: "Notificaciones: 1 sin leer" }),
  );
  expect(screen.getByText("Aviso de prueba")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Marcar como leída" }));
  await waitFor(() =>
    expect(service.markNotificationRead).toHaveBeenCalledWith(
      "synthetic-token",
      "n1",
    ),
  );
  expect(
    await screen.findByRole("button", { name: "Notificaciones" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Ver todas las notificaciones" }),
  ).toHaveAttribute("href", "/asegurado/notificaciones");
});

const notice = (id: string, extra: object = {}) => ({
  id,
  title: `Aviso ${id}`,
  body: "Detalle",
  createdAt: "2026-12-09T12:00:00Z",
  readAt: null,
  type: "claim_deadline" as const,
  href: null,
  ...extra,
});

function renderBell() {
  render(
    <MemoryRouter>
      <NotificationsProvider enabled>
        <main id="contenido" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<p>Inicio</p>} />
            <Route path="/asegurado/reembolsos" element={<p>Destino</p>} />
          </Routes>
        </main>
        <NotificationBell />
      </NotificationsProvider>
    </MemoryRouter>,
  );
}

test("enlaza solo avisos con destino, muestra primero las no leídas y al abrirlo lo marca y navega", async () => {
  const user = userEvent.setup();
  jest.mocked(service.listNotifications).mockResolvedValue({
    notifications: [
      notice("leida", { readAt: "2026-12-09T13:00:00Z" }),
      notice("con", { href: "/asegurado/reembolsos" }),
      notice("sin"),
    ],
  });
  jest
    .mocked(service.markNotificationRead)
    .mockResolvedValue({ notification: notice("con") });
  renderBell();
  await user.click(
    await screen.findByRole("button", { name: "Notificaciones: 2 sin leer" }),
  );
  expect(
    screen
      .getAllByRole("listitem")
      .map((li) => li.querySelector("strong")?.textContent),
  ).toEqual(["Aviso con", "Aviso sin", "Aviso leida"]);
  expect(screen.queryByRole("link", { name: "Aviso sin" })).toBeNull();
  await user.click(screen.getByRole("link", { name: "Aviso con" }));
  expect(screen.getByText("Destino")).toBeInTheDocument();
  expect(screen.queryByText("Sus notificaciones")).not.toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveFocus();
  expect(service.markNotificationRead).toHaveBeenCalledWith(
    "synthetic-token",
    "con",
  );
});

test("si la carga falla no afirma que no hay avisos, y vuelve a cargar al abrir", async () => {
  const user = userEvent.setup();
  jest
    .mocked(service.listNotifications)
    .mockRejectedValue(new Error("detalle interno"));
  renderBell();
  const bell = screen.getByRole("button", { name: "Notificaciones" });
  await user.click(bell);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos consultar las notificaciones.",
  );
  expect(screen.queryByText(/No tiene notificaciones/)).not.toBeInTheDocument();
  jest
    .mocked(service.listNotifications)
    .mockResolvedValue({ notifications: [notice("nuevo")] });
  await user.click(bell);
  await user.click(bell);
  expect(await screen.findByText("Aviso nuevo")).toBeInTheDocument();
});
