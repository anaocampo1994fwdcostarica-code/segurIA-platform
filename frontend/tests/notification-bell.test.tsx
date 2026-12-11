import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import NotificationBell from "../src/components/private/NotificationBell";
import { NotificationsProvider } from "../src/components/private/NotificationsProvider";
import * as service from "../src/services/notificationService";

jest.mock("../src/config", () => ({ API_BASE_URL: "", API_TIMEOUT_MS: 1000 }));
jest.mock("../src/services/notificationService");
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
