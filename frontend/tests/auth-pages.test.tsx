import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import RequireAuth from "../src/auth/RequireAuth";
import RequireRole, { RoleHomeRedirect } from "../src/auth/RequireRole";
import LoginPage from "../src/pages/auth/LoginPage";
import MyAccountPage from "../src/pages/auth/MyAccountPage";
import RecoverPasswordPage from "../src/pages/auth/RecoverPasswordPage";
import ResetPasswordPage from "../src/pages/auth/ResetPasswordPage";
import {
  requestPasswordReset,
  resetPassword,
} from "../src/services/authService";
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
jest.mock("../src/services/authService", () => ({
  ...jest.requireActual("../src/services/authService"),
  requestPasswordReset: jest.fn(),
  resetPassword: jest.fn(),
}));
const mockedRequest = jest.mocked(requestPasswordReset);
const mockedReset = jest.mocked(resetPassword);

const TOKEN = "T".repeat(43);
const PASSWORD = "contraseña sintética larga";

function renderApp(
  entry: string | { pathname: string; state?: unknown },
  options?: Parameters<typeof build>[0],
) {
  const built = build(options);
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/" element={<p>Página de inicio</p>} />
          <Route path="/registro" element={<p>Página de registro</p>} />
          <Route path="/iniciar-sesion" element={<LoginPage />} />
          <Route
            path="/recuperar-contrasena"
            element={<RecoverPasswordPage />}
          />
          <Route
            path="/restablecer-contrasena"
            element={<ResetPasswordPage />}
          />
          <Route element={<RequireAuth />}>
            <Route path="/mi-cuenta" element={<MyAccountPage />} />
            <Route path="/privada" element={<p>Contenido privado</p>} />
            {/* Tarea 1.6: tras iniciar sesión sin destino previo se va a /inicio, que redirige al
              portal del rol (aquí el del asegurado muestra la cuenta como contenido de prueba). */}
            <Route path="/inicio" element={<RoleHomeRedirect />} />
            <Route element={<RequireRole roles={["insured"]} />}>
              <Route path="/asegurado" element={<MyAccountPage />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return built;
}

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("LoginPage", () => {
  async function fill(
    user: ReturnType<typeof userEvent.setup>,
    email = " Persona@Example.TEST ",
    password = "  mi clave  ",
  ) {
    await user.type(screen.getByLabelText("Correo electrónico"), email);
    await user.type(screen.getByLabelText("Contraseña"), password);
  }

  it("inicia sesión: normaliza el correo, no altera la contraseña y navega a Mi cuenta", async () => {
    const user = userEvent.setup();
    const { api } = renderApp("/iniciar-sesion");
    const email = screen.getByLabelText("Correo electrónico");
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(screen.queryByText(/recordarme/i)).not.toBeInTheDocument();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(api.login).toHaveBeenCalledWith(
      "persona@example.test",
      "  mi clave  ",
    );
    expect(
      await screen.findByRole("heading", {
        name: /Le damos la bienvenida, Persona Sintética/,
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText(identity.email)).toBeInTheDocument();
  });

  it("respeta un destino interno previo y rechaza redirecciones abiertas", async () => {
    const user = userEvent.setup();
    renderApp({ pathname: "/iniciar-sesion", state: { from: "/privada" } });
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(await screen.findByText("Contenido privado")).toBeInTheDocument();
  });

  it("un destino externo se ignora", async () => {
    const user = userEvent.setup();
    renderApp({
      pathname: "/iniciar-sesion",
      state: { from: "//evil.example/x" },
    });
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(
      await screen.findByRole("heading", { name: /Le damos la bienvenida/ }),
    ).toBeInTheDocument();
  });

  it("muestra el mismo mensaje genérico ante cualquier 401", async () => {
    const user = userEvent.setup();
    const { api } = renderApp("/iniciar-sesion");
    api.login.mockRejectedValue(httpError(401, "INVALID_CREDENTIALS"));
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Correo electrónico o contraseña incorrectos.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(
      /suspendid|bloquead|verific/i,
    );
  });

  it("distingue 429, 503 y errores de conexión", async () => {
    const user = userEvent.setup();
    const { api } = renderApp("/iniciar-sesion");
    await fill(user);
    api.login.mockRejectedValueOnce(httpError(429, "LOGIN_RATE_LIMITED", 600));
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Demasiadas solicitudes/,
    );
    api.login.mockRejectedValueOnce(httpError(503, "SERVICE_UNAVAILABLE"));
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/no está disponible/),
    );
    api.login.mockRejectedValueOnce(transportError("network"));
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/conectar/),
    );
  });

  it("valida campos vacíos o inválidos sin llamar al servidor", async () => {
    const user = userEvent.setup();
    const { api } = renderApp("/iniciar-sesion");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(
      screen.getByText("Ingrese un correo electrónico válido."),
    ).toBeInTheDocument();
    expect(screen.getByText("Ingrese su contraseña.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(api.login).not.toHaveBeenCalled();
  });

  it("impide el envío duplicado mientras se procesa", async () => {
    const user = userEvent.setup();
    const { api } = renderApp("/iniciar-sesion");
    const gate = deferred<unknown>();
    api.login.mockImplementationOnce(() => gate.promise as Promise<never>);
    await fill(user);
    const button = screen.getByRole("button", { name: "Iniciar sesión" });
    await user.click(button);
    await user.click(screen.getByRole("button", { name: /Iniciando sesión/ }));
    expect(api.login).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /Iniciando sesión/ }),
    ).toBeDisabled();
    gate.resolve(session());
    expect(
      await screen.findByRole("heading", { name: /Le damos la bienvenida/ }),
    ).toBeInTheDocument();
  });

  it("controla la visibilidad de la contraseña con un botón accesible y enlaza a recuperación y registro", async () => {
    const user = userEvent.setup();
    renderApp("/iniciar-sesion");
    const input = screen.getByLabelText("Contraseña");
    const toggle = screen.getByRole("button", { name: "Mostrar contraseña" });
    expect(input).toHaveAttribute("type", "password");
    await user.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Ocultar contraseña" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("link", { name: "¿Olvidó su contraseña?" }),
    ).toHaveAttribute("href", "/recuperar-contrasena");
    expect(
      screen.getByRole("link", { name: "Cree su cuenta" }),
    ).toHaveAttribute("href", "/registro");
    expect(
      screen.getByRole("link", { name: /Volver al inicio/ }),
    ).toHaveAttribute("href", "/");
  });

  it("informa sesión expirada o incierta y permite reintentar un cierre no confirmado", async () => {
    const user = userEvent.setup();
    const built = renderApp("/iniciar-sesion");
    built.api.login.mockResolvedValueOnce(session());
    await act(async () => {
      await built.coordinator.login("a@example.test", "x");
    });
    built.api.logout.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    await act(async () => {
      await built.coordinator.logout();
    });
    expect(
      await screen.findByText(/No pudimos confirmar el cierre/),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Reintentar el cierre de sesión" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText(/No pudimos confirmar el cierre/),
      ).not.toBeInTheDocument(),
    );
    expect(built.api.logout).toHaveBeenCalledTimes(2);
  });
});

describe("RecoverPasswordPage", () => {
  it("responde de forma genérica ante 202 sin confirmar que la cuenta existe", async () => {
    const user = userEvent.setup();
    mockedRequest.mockResolvedValue({ message: "x" });
    renderApp("/recuperar-contrasena");
    await user.type(
      screen.getByLabelText("Correo electrónico"),
      " Persona@Example.test ",
    );
    await user.click(
      screen.getByRole("button", { name: "Enviar enlace de recuperación" }),
    );
    expect(mockedRequest).toHaveBeenCalledWith("persona@example.test");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Si existe una cuenta que puede recuperar su contraseña con este correo electrónico, recibirá las instrucciones correspondientes.",
    );
    expect(
      screen.queryByText(/enviamos|entregado|existe la cuenta/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Volver a iniciar sesión/ }),
    ).toHaveAttribute("href", "/iniciar-sesion");
  });

  it("valida el correo, evita duplicados y gestiona 429, 503 y conexión", async () => {
    const user = userEvent.setup();
    renderApp("/recuperar-contrasena");
    await user.click(
      screen.getByRole("button", { name: "Enviar enlace de recuperación" }),
    );
    expect(
      screen.getByText("Ingrese un correo electrónico válido."),
    ).toBeInTheDocument();
    expect(mockedRequest).not.toHaveBeenCalled();
    await user.type(
      screen.getByLabelText("Correo electrónico"),
      "a@example.test",
    );
    const gate = deferred<unknown>();
    mockedRequest.mockImplementationOnce(() => gate.promise as Promise<never>);
    await user.click(
      screen.getByRole("button", { name: "Enviar enlace de recuperación" }),
    );
    await user.click(screen.getByRole("button", { name: /Enviando/ }));
    expect(mockedRequest).toHaveBeenCalledTimes(1);
    gate.reject(httpError(429, "FORGOT_PASSWORD_RATE_LIMITED"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Demasiadas solicitudes/,
    );
    mockedRequest.mockRejectedValueOnce(httpError(503, "SERVICE_UNAVAILABLE"));
    await user.click(
      screen.getByRole("button", { name: "Enviar enlace de recuperación" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/no está disponible/),
    );
    mockedRequest.mockRejectedValueOnce(transportError("timeout"));
    await user.click(
      screen.getByRole("button", { name: "Enviar enlace de recuperación" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/tardó/),
    );
  });
});

describe("ResetPasswordPage", () => {
  const open = (hash = `#token=${TOKEN}`) => {
    window.history.replaceState(null, "", `/restablecer-contrasena${hash}`);
    return renderApp("/restablecer-contrasena");
  };
  const fillBoth = async (
    user: ReturnType<typeof userEvent.setup>,
    password = PASSWORD,
    confirmation = password,
  ) => {
    await user.type(screen.getByLabelText("Nueva contraseña"), password);
    await user.type(
      screen.getByLabelText("Confirmar contraseña"),
      confirmation,
    );
  };
  const submit = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: "Restablecer contraseña" }));

  it("elimina el fragmento sensible, no actúa al abrir y no usa almacenamiento", () => {
    const setItem = jest.spyOn(Storage.prototype, "setItem");
    open();
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("");
    expect(mockedReset).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Restablecer contraseña" }),
    ).toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    jest.restoreAllMocks();
  });

  it("restablece con éxito: envía solo token y contraseña, limpia el estado y no inicia sesión", async () => {
    const user = userEvent.setup();
    mockedReset.mockResolvedValue({ message: "x" });
    const built = open();
    await act(async () => {
      await built.coordinator.login("a@example.test", "x"); // sesión previa en memoria
    });
    await fillBoth(user);
    await submit(user);
    expect(mockedReset).toHaveBeenCalledWith(TOKEN, PASSWORD);
    expect(mockedReset.mock.calls[0]).toHaveLength(2);
    expect(
      await screen.findByRole("heading", {
        name: "Su contraseña fue actualizada",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      /cerramos las sesiones anteriores/,
    );
    expect(built.coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
    });
    expect(
      screen.getByRole("link", { name: "Iniciar sesión" }),
    ).toHaveAttribute("href", "/iniciar-sesion");
  });

  it("valida longitud, bytes UTF-8 y coincidencia sin llamar al servidor", async () => {
    const user = userEvent.setup();
    open();
    await fillBoth(user, "corta", "corta");
    await submit(user);
    expect(
      screen.getByText(/entre 15 y 64 caracteres/i, { selector: ".ds-error" }),
    ).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Nueva contraseña"));
    await user.clear(screen.getByLabelText("Confirmar contraseña"));
    const tooManyBytes = "😀".repeat(19); // 38 caracteres, 76 bytes
    await fillBoth(user, tooManyBytes, tooManyBytes);
    await submit(user);
    expect(screen.getByText(/72 bytes UTF-8/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Nueva contraseña"));
    await user.clear(screen.getByLabelText("Confirmar contraseña"));
    await fillBoth(user, PASSWORD, `${PASSWORD}x`);
    await submit(user);
    expect(
      screen.getByText("La confirmación de contraseña no coincide."),
    ).toBeInTheDocument();
    expect(mockedReset).not.toHaveBeenCalled();
  });

  it.each([
    ["sin token", ""],
    ["con formato inválido", "#token=corto"],
  ])("enlace %s: estado genérico y opción de solicitar otro", (_, hash) => {
    open(hash);
    expect(
      screen.getByRole("heading", { name: "El enlace no está disponible" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Solicitar un nuevo enlace" }),
    ).toHaveAttribute("href", "/recuperar-contrasena");
  });

  it("rechazo definitivo del token: lo descarta y ofrece solicitar otro", async () => {
    const user = userEvent.setup();
    mockedReset.mockRejectedValue(httpError(400, "INVALID_RESET_TOKEN"));
    open();
    await fillBoth(user);
    await submit(user);
    expect(
      await screen.findByRole("heading", {
        name: "El enlace no está disponible",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nueva contraseña")).not.toBeInTheDocument();
  });

  it("una política rechazada o un error transitorio conservan el token para un reintento explícito", async () => {
    const user = userEvent.setup();
    mockedReset
      .mockRejectedValueOnce(
        httpError(400, "VALIDATION_ERROR") &&
          Object.assign(httpError(400, "VALIDATION_ERROR"), {
            fieldErrors: [
              {
                path: "password",
                message: "La contraseña es demasiado común o repetitiva",
              },
            ],
          }),
      )
      .mockRejectedValueOnce(httpError(503, "SERVICE_UNAVAILABLE"))
      .mockResolvedValueOnce({ message: "x" });
    open();
    await fillBoth(user);
    await submit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /común o repetitiva/,
    );
    await submit(user);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/no está disponible/),
    );
    await submit(user);
    expect(
      await screen.findByRole("heading", {
        name: "Su contraseña fue actualizada",
      }),
    ).toBeInTheDocument();
    expect(mockedReset).toHaveBeenCalledTimes(3);
    for (const call of mockedReset.mock.calls) expect(call[0]).toBe(TOKEN); // mismo token, sin reintentos automáticos
  });

  it("resultado incierto (timeout): advierte que pudo completarse y solo reintenta de forma explícita", async () => {
    const user = userEvent.setup();
    mockedReset
      .mockRejectedValueOnce(transportError("timeout"))
      .mockResolvedValueOnce({ message: "x" });
    open();
    await fillBoth(user);
    await submit(user);
    expect(
      await screen.findByRole("heading", {
        name: "No pudimos confirmar el cambio",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      /ya haya sido actualizada/,
    );
    expect(mockedReset).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("link", { name: "Iniciar sesión" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Solicitar un nuevo enlace" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Volver a intentarlo" }),
    );
    await fillBoth(user);
    await submit(user);
    expect(
      await screen.findByRole("heading", {
        name: "Su contraseña fue actualizada",
      }),
    ).toBeInTheDocument();
  });

  it("impide el envío duplicado", async () => {
    const user = userEvent.setup();
    const gate = deferred<unknown>();
    mockedReset.mockImplementationOnce(() => gate.promise as Promise<never>);
    open();
    await fillBoth(user);
    await submit(user);
    await user.click(screen.getByRole("button", { name: /Restableciendo/ }));
    expect(mockedReset).toHaveBeenCalledTimes(1);
    gate.resolve({ message: "x" });
    expect(
      await screen.findByRole("heading", {
        name: "Su contraseña fue actualizada",
      }),
    ).toBeInTheDocument();
  });
});

describe("RequireAuth y Mi cuenta", () => {
  it("restaura la sesión al abrir una ruta privada sin mostrar contenido antes", async () => {
    const built = renderApp("/privada");
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
    expect(screen.getByText("Verificando su sesión…")).toBeInTheDocument();
    expect(await screen.findByText("Contenido privado")).toBeInTheDocument();
    expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(built.api.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("sin sesión redirige al inicio de sesión sin bucles de renovación", async () => {
    const built = renderApp("/privada");
    built.api.getCsrfToken.mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    expect(
      await screen.findByRole("heading", { name: "Iniciar sesión" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
    expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(built.api.refreshSession).not.toHaveBeenCalled();
  });

  it("indisponibilidad: no revela contenido ni confunde con ausencia de sesión; permite reintentar", async () => {
    const user = userEvent.setup();
    const built = renderApp("/privada");
    built.api.getCsrfToken.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    expect(
      await screen.findByRole("heading", { name: "Servicio no disponible" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Contenido privado")).toBeInTheDocument();
  });

  describe("indisponibilidad con espera indicada por el servidor (429)", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const advance = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    it("reintenta solo tras la espera, sin cerrar la sesión ni mandar al inicio de sesión", async () => {
      const built = renderApp("/privada");
      built.api.getCsrfToken.mockRejectedValueOnce(
        httpError(429, "CSRF_RATE_LIMITED", 5),
      );
      expect(
        await screen.findByRole("heading", { name: "Servicio no disponible" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Reintentaremos automáticamente/),
      ).toBeInTheDocument();
      expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
      expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
      // Antes de la espera no reintenta.
      await advance(4_000);
      expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
      await advance(1_500);
      expect(await screen.findByText("Contenido privado")).toBeInTheDocument();
      expect(built.api.getCsrfToken).toHaveBeenCalledTimes(2);
      expect(built.api.logout).not.toHaveBeenCalled();
    });

    it("tras varios reintentos fallidos se detiene y deja el botón manual", async () => {
      const built = renderApp("/privada");
      built.api.getCsrfToken.mockRejectedValue(
        httpError(429, "CSRF_RATE_LIMITED", 3),
      );
      await screen.findByRole("heading", { name: "Servicio no disponible" });
      for (let i = 0; i < 6; i += 1) await advance(4_000);
      // 1 intento inicial + 4 reintentos automáticos, y ninguno más.
      expect(built.api.getCsrfToken).toHaveBeenCalledTimes(5);
      expect(
        screen.queryByText(/Reintentaremos automáticamente/),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Reintentar" }),
      ).toBeInTheDocument();
    });

    it("sin espera indicada (503) no reintenta solo", async () => {
      const built = renderApp("/privada");
      built.api.getCsrfToken.mockRejectedValue(
        httpError(503, "SERVICE_UNAVAILABLE"),
      );
      await screen.findByRole("heading", { name: "Servicio no disponible" });
      await advance(300_000);
      expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByText(/Reintentaremos automáticamente/),
      ).not.toBeInTheDocument();
    });

    it("si al reintentar el servidor responde 401, se va al inicio de sesión (no hay sesión)", async () => {
      const built = renderApp("/privada");
      built.api.getCsrfToken
        .mockRejectedValueOnce(httpError(429, "CSRF_RATE_LIMITED", 2))
        .mockRejectedValueOnce(httpError(401, "UNAUTHENTICATED"));
      await screen.findByRole("heading", { name: "Servicio no disponible" });
      await advance(2_500);
      expect(
        await screen.findByRole("heading", { name: "Iniciar sesión" }),
      ).toBeInTheDocument();
    });
  });

  it("las páginas públicas no consultan ni renuevan la sesión", () => {
    const built = renderApp("/iniciar-sesion");
    expect(built.api.getCsrfToken).not.toHaveBeenCalled();
    expect(built.api.refreshSession).not.toHaveBeenCalled();
  });

  it("Mi cuenta muestra solo datos reales de /me y cierra la sesión de verdad", async () => {
    const user = userEvent.setup();
    const built = renderApp("/mi-cuenta");
    const list = await screen
      .findByRole("list", { hidden: true })
      .catch(() => null);
    void list;
    const dl = await screen.findByLabelText("Datos de la cuenta");
    expect(within(dl).getByText(identity.fullName)).toBeInTheDocument();
    expect(within(dl).getByText(identity.email)).toBeInTheDocument();
    expect(within(dl).getByText("Asegurado")).toBeInTheDocument();
    expect(within(dl).getByText("Activa")).toBeInTheDocument();
    expect(
      screen.queryByText(/póliza|reembolso|cobertura|organización/i),
    ).not.toBeInTheDocument();
    expect(built.api.getMe).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(
      await screen.findByRole("heading", { name: "Iniciar sesión" }),
    ).toBeInTheDocument();
    expect(built.api.logout).toHaveBeenCalledWith("csrf-shared");
  });

  it("si /me no está disponible muestra un error recuperable sin datos inventados", async () => {
    const user = userEvent.setup();
    const built = renderApp("/mi-cuenta");
    built.api.getMe.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no está disponible/,
    );
    expect(
      screen.queryByLabelText("Datos de la cuenta"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByLabelText("Datos de la cuenta"),
    ).toBeInTheDocument();
  });
});
