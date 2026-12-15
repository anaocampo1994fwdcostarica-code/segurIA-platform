// Baja de la cuenta: página, coordinador de sesión y pantalla final (datos sintéticos).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import RequireAuth from "../src/auth/RequireAuth";
import PrivateLayout from "../src/components/private/PrivateLayout";
import MyAccountPage from "../src/pages/auth/MyAccountPage";
import DeleteAccountPage from "../src/pages/private/DeleteAccountPage";
import AccountDeletedPage from "../src/pages/public/AccountDeletedPage";
import { deleteAccount } from "../src/services/authService";
import type { UserRole } from "../src/types/auth";
import {
  build,
  channelBus,
  httpError,
  session,
  transportError,
} from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const PHRASE = "ELIMINAR MI CUENTA";
const submitName = "Eliminar mi cuenta definitivamente";

function renderPage(role: UserRole = "insured", entry = "/cuenta/eliminar") {
  const bus = channelBus();
  const built = build({ channel: bus.create() });
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-1", fullName: "Persona Sintética", role } }),
  );
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/iniciar-sesion" element={<p>Pantalla de acceso</p>} />
          <Route path="/cuenta-eliminada" element={<AccountDeletedPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<PrivateLayout />}>
              <Route path="/mi-cuenta" element={<MyAccountPage />} />
              <Route path="/cuenta/eliminar" element={<DeleteAccountPage />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return { ...built, bus };
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    await screen.findByLabelText("Contraseña actual"),
    "clave sintética",
  );
  await user.type(screen.getByLabelText(`Escriba ${PHRASE}`), PHRASE);
  await user.click(screen.getByRole("button", { name: submitName }));
}

describe("Eliminar cuenta", () => {
  it.each(["insured", "insurer_manager", "platform_admin"] as const)(
    "%s llega desde Mi cuenta, no desde el menú principal",
    async (role) => {
      const user = userEvent.setup();
      // /me falla: el acceso a la eliminación no depende de esa consulta.
      const { api } = renderPage(role, "/mi-cuenta");
      api.getMe.mockRejectedValue(httpError(503, "SERVICE_UNAVAILABLE"));
      await screen.findByRole("button", { name: "Reintentar" });
      const section = screen.getByRole("region", {
        name: "Seguridad y privacidad",
      });
      const nav = screen.getByRole("navigation", {
        name: "Navegación privada",
      });
      expect(nav).not.toHaveTextContent(/eliminar/i);
      expect(
        within(section).queryByRole("link", {
          name: "Ir al Centro de Privacidad",
        }) !== null,
      ).toBe(role === "insured");
      if (role === "insured") {
        expect(
          within(section).queryByRole("link", { name: "Eliminar mi cuenta" }),
        ).not.toBeInTheDocument();
        return;
      }
      await user.click(
        within(section).getByText("Derechos sobre sus datos personales"),
      );
      const link = within(section).getByRole("link", {
        name: "Eliminar mi cuenta",
      });
      expect(link).toHaveAttribute("href", "/cuenta/eliminar");
      await user.click(link);
      expect(
        await screen.findByRole("heading", { name: "Eliminar mi cuenta" }),
      ).toBeInTheDocument();
    },
  );

  it("mantiene el botón deshabilitado hasta tener contraseña y frase exacta", async () => {
    const user = userEvent.setup();
    const { api } = renderPage();
    const button = await screen.findByRole("button", { name: submitName });
    expect(button).toBeDisabled();
    const phrase = screen.getByLabelText(`Escriba ${PHRASE}`);
    await user.type(phrase, PHRASE);
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Contraseña actual"), "x");
    expect(button).toBeEnabled();
    await user.clear(phrase);
    await user.type(phrase, "eliminar mi cuenta{Enter}");
    expect(button).toBeDisabled();
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it("informa una contraseña incorrecta sin cerrar la sesión", async () => {
    const user = userEvent.setup();
    const { api, coordinator } = renderPage();
    api.deleteAccount.mockRejectedValue(
      httpError(403, "REAUTHENTICATION_FAILED"),
    );
    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La contraseña no es correcta",
    );
    const password = screen.getByLabelText("Contraseña actual");
    await waitFor(() => expect(password).toHaveFocus());
    expect(password).toHaveValue("");
    expect(coordinator.getState().status).toBe("authenticated");
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
    expect(api.logout).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "completed", notice: "sent" }, /Enviamos un correo/],
    [{ status: "completed", notice: "simulated" }, /modo simulado/],
    [{ status: "completed", notice: "disabled" }, /deshabilitado/],
    [{ status: "completed", notice: "not_sent" }, /No se envió el correo/],
    [{ status: "completed", notice: "otro" }, /Cerramos su sesión/],
    [{ status: "pending" }, /quedó registrada y se completará/],
  ])(
    "limpia la sesión sin logout y muestra el resultado %j",
    async (response, text) => {
      const user = userEvent.setup();
      const { api, coordinator, bus } = renderPage();
      api.deleteAccount.mockResolvedValue(response);
      await fillAndSubmit(user);
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
      expect(screen.queryByText("Pantalla de acceso")).not.toBeInTheDocument();
      expect(screen.queryAllByText(/Enviamos un correo/)).toHaveLength(
        response.notice === "sent" ? 1 : 0,
      );
      expect(coordinator.getState()).toMatchObject({
        status: "unauthenticated",
        user: null,
      });
      expect(api.deleteAccount).toHaveBeenCalledWith(
        expect.stringMatching(/^access-/),
        "csrf-shared",
        "clave sintética",
      );
      expect(api.logout).not.toHaveBeenCalled();
      expect(bus.posted).toContainEqual({ type: "logged-out" });
    },
  );

  it.each([
    [
      httpError(409, "LAST_PLATFORM_ADMIN"),
      /única cuenta de Administrador de plataforma/,
    ],
    [httpError(400), /Revise la contraseña/],
    [httpError(403, "ORIGIN_NOT_ALLOWED"), /validar el origen/],
    [httpError(429), /Demasiadas solicitudes/],
    [httpError(503), /no está disponible/],
    [httpError(500), /No pudimos eliminar su cuenta/],
    [transportError("timeout"), /es posible que la solicitud/],
  ])(
    "explica el error %s sin repetir ni cerrar sesión",
    async (error, text) => {
      const user = userEvent.setup();
      const { api, coordinator } = renderPage();
      api.deleteAccount.mockRejectedValue(error);
      await fillAndSubmit(user);
      expect(await screen.findByRole("alert")).toHaveTextContent(text);
      expect(api.deleteAccount).toHaveBeenCalledTimes(1);
      expect(coordinator.getState().status).toBe("authenticated");
    },
  );

  it("ante 401 renueva la sesión pero no repite la baja", async () => {
    const user = userEvent.setup();
    const { api } = renderPage();
    api.deleteAccount.mockRejectedValue(httpError(401));
    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Vuelva a enviar la solicitud",
    );
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
    expect(api.refreshSession).toHaveBeenCalledTimes(2);
  });

  it("ante CSRF_INVALID pide otro token solo en el siguiente envío manual", async () => {
    const user = userEvent.setup();
    const { api } = renderPage();
    api.deleteAccount.mockRejectedValueOnce(httpError(403, "CSRF_INVALID"));
    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Vuelva a enviarla",
    );
    expect(api.deleteAccount).toHaveBeenCalledTimes(1);
    const before = api.getCsrfToken.mock.calls.length;
    await user.click(screen.getByRole("button", { name: submitName }));
    await screen.findByRole("heading", { name: "Su cuenta fue eliminada" });
    expect(api.getCsrfToken).toHaveBeenCalledTimes(before + 1);
  });

  it("trata una respuesta ilegible como resultado incierto", async () => {
    const user = userEvent.setup();
    const { api, coordinator } = renderPage();
    api.deleteAccount.mockResolvedValue({ otra: true });
    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "es posible que la solicitud",
    );
    expect(coordinator.getState().status).toBe("authenticated");
  });

  it("la pantalla final sin resultado no afirma nada", () => {
    const { coordinator } = build();
    render(
      <AuthProvider coordinator={coordinator}>
        <MemoryRouter>
          <AccountDeletedPage />
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(
      screen.getByRole("heading", {
        name: "Sin información de una baja reciente",
      }),
    ).toBeInTheDocument();
  });

  it("un nuevo inicio de sesión descarta el resultado de la baja", async () => {
    const { coordinator } = build();
    await coordinator.restore();
    await coordinator.deleteAccount("clave sintética");
    expect(coordinator.getState().accountDeletion).toBeTruthy();
    await coordinator.login("persona@example.test", "clave sintética");
    expect(coordinator.getState().accountDeletion).toBeNull();
  });

  it("envía el cuerpo estricto con Bearer, cookie del mismo origen y CSRF", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "pending" }), {
        status: 202,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(deleteAccount("t", "c", "p")).resolves.toEqual({
      status: "pending",
    });
    const [url, init] = fetchMock.mock.calls.find(
      ([url]) => url === "/api/auth/account/delete",
    )!;
    expect(url).toBe("/api/auth/account/delete");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      headers: { Authorization: "Bearer t", "x-csrf-token": "c" },
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      password: "p",
      confirmation: PHRASE,
    });
    fetchMock.mockRestore();
  });
});
