import {
  AuthRequiredError,
  StaleSessionError,
  UncertainSessionError,
} from "../src/auth/sessionCoordinator";
import {
  build,
  channelBus,
  deferred,
  fakeLocks,
  flush,
  httpError,
  identity,
  session,
  transportError,
} from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const expire = (clock: { t: number }) => (clock.t += 16 * 60 * 1000);

describe("restauración de sesión", () => {
  it("sin cookie: CSRF 401 → no autenticado y no se intenta renovar", async () => {
    const { api, coordinator } = build();
    api.getCsrfToken.mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    await coordinator.restore();
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
    });
    expect(api.refreshSession).not.toHaveBeenCalled();
    await coordinator.restore(); // sin bucle: no vuelve a consultar
    expect(api.getCsrfToken).toHaveBeenCalledTimes(1);
  });

  it("con sesión válida: CSRF → refresh y queda autenticado con datos del servidor", async () => {
    const { api, coordinator } = build();
    await coordinator.restore();
    expect(api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(api.refreshSession).toHaveBeenCalledWith("csrf-shared");
    expect(coordinator.getState()).toMatchObject({
      status: "authenticated",
      user: { id: "u-1" },
    });
    expect(api.getMe).not.toHaveBeenCalled(); // /me solo cuando se necesita
  });

  it("503 o 429 al restaurar: no disponible, recuperable, sin declarar sesión cerrada", async () => {
    const { api, coordinator } = build();
    api.getCsrfToken.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    await coordinator.restore();
    expect(coordinator.getState().status).toBe("unavailable");
    api.getCsrfToken.mockRejectedValueOnce(
      httpError(429, "CSRF_RATE_LIMITED", 120),
    );
    await coordinator.restore();
    expect(coordinator.getState()).toMatchObject({
      status: "unavailable",
      retryAfterSeconds: 120,
    });
    await coordinator.restore(); // reintento explícito
    expect(coordinator.getState().status).toBe("authenticated");
  });

  it("un fallo de red al pedir el CSRF (nada mutado) es no disponible, no incierto", async () => {
    const { api, coordinator } = build();
    api.getCsrfToken.mockRejectedValueOnce(transportError("network"));
    await coordinator.restore();
    expect(coordinator.getState().status).toBe("unavailable");
    expect(api.refreshSession).not.toHaveBeenCalled();
  });
});

describe("renovación única (R51)", () => {
  it("solicitudes simultáneas comparten UNA renovación", async () => {
    const clock = { t: 0 };
    const { api, coordinator } = build({ now: () => clock.t });
    await coordinator.login("a@example.test", "x");
    expire(clock);
    const gate = deferred<unknown>();
    api.refreshSession.mockImplementationOnce(
      () => gate.promise as Promise<never>,
    );
    const op = jest.fn().mockResolvedValue("ok");
    const calls = [1, 2, 3].map(() => coordinator.authorized(op));
    await flush();
    expect(api.refreshSession).toHaveBeenCalledTimes(1);
    gate.resolve(session({ accessToken: "renovado" }));
    await expect(Promise.all(calls)).resolves.toEqual(["ok", "ok", "ok"]);
    expect(op).toHaveBeenCalledTimes(3);
    expect(op).toHaveBeenCalledWith("renovado");
    expect(api.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("dos pestañas con Web Locks nunca solapan CSRF + refresh", async () => {
    const locks = fakeLocks();
    const events: string[] = [];
    const make = () => {
      const built = build({ locks });
      built.api.getCsrfToken.mockImplementation(async () => {
        events.push("csrf");
        await flush();
        return { csrfToken: "csrf-shared" };
      });
      built.api.refreshSession.mockImplementation(async () => {
        events.push("refresh");
        await flush();
        events.push("done");
        return session();
      });
      return built.coordinator;
    };
    const [a, b] = [make(), make()];
    await Promise.all([a.restore(), b.restore()]);
    expect(events).toEqual([
      "csrf",
      "refresh",
      "done",
      "csrf",
      "refresh",
      "done",
    ]);
    expect(locks.request).toHaveBeenCalledTimes(2);
  });

  it("sin Web Locks no hay renovación automática: se pide iniciar sesión", async () => {
    const { api, coordinator } = build({ locks: null });
    await coordinator.restore();
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      notice: "locks-unavailable",
    });
    expect(api.getCsrfToken).not.toHaveBeenCalled();
    expect(api.refreshSession).not.toHaveBeenCalled();
    // El inicio de sesión sigue funcionando y un 401 posterior no dispara renovaciones.
    await coordinator.login("a@example.test", "x");
    const op = jest.fn().mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    await expect(coordinator.authorized(op)).rejects.toBeInstanceOf(
      AuthRequiredError,
    );
    expect(api.refreshSession).not.toHaveBeenCalled();
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      notice: "expired",
    });
  });

  it("timeout del refresh: estado incierto, sin reintento y avisa a otras pestañas", async () => {
    const bus = channelBus();
    const a = build({ channel: bus.create() });
    const b = build({ channel: bus.create() });
    await a.coordinator.login("a@example.test", "x");
    await b.coordinator.login("a@example.test", "x");
    a.api.refreshSession.mockRejectedValue(transportError("timeout"));
    const clock = { t: 0 };
    void clock;
    await expect(a.coordinator.refresh()).rejects.toMatchObject({
      kind: "timeout",
    });
    expect(a.coordinator.getState()).toMatchObject({
      status: "uncertain",
      user: null,
    });
    await flush();
    expect(b.coordinator.getState().status).toBe("uncertain");
    // Nueva renovación automática: rechazada sin tocar la red.
    await expect(a.coordinator.refresh()).rejects.toBeInstanceOf(
      UncertainSessionError,
    );
    await expect(a.coordinator.authorized(jest.fn())).rejects.toBeInstanceOf(
      UncertainSessionError,
    );
    expect(a.api.refreshSession).toHaveBeenCalledTimes(1);
    // Solo un inicio de sesión explícito sale del estado incierto.
    await a.coordinator.login("a@example.test", "x");
    expect(a.coordinator.getState().status).toBe("authenticated");
  });

  it("respuesta ilegible del refresh también es incierta", async () => {
    const { api, coordinator } = build();
    api.refreshSession.mockResolvedValue({ basura: true });
    await coordinator.restore();
    expect(coordinator.getState().status).toBe("uncertain");
  });

  it("diferencia 401, 403, 429 y 503 durante la renovación", async () => {
    const clock = { t: 0 };
    const { api, coordinator } = build({ now: () => clock.t });
    await coordinator.login("a@example.test", "x");
    expire(clock);
    api.refreshSession.mockRejectedValueOnce(
      httpError(503, "SERVICE_UNAVAILABLE"),
    );
    await expect(coordinator.authorized(jest.fn())).rejects.toMatchObject({
      status: 503,
    });
    // 503 no borra la identidad ni declara la sesión cerrada.
    expect(coordinator.getState()).toMatchObject({
      status: "unavailable",
      user: { id: "u-1" },
    });
    api.refreshSession.mockRejectedValueOnce(
      httpError(429, "REFRESH_RATE_LIMITED", 60),
    );
    await coordinator.restore();
    expect(coordinator.getState()).toMatchObject({
      status: "unavailable",
      retryAfterSeconds: 60,
    });
    api.refreshSession.mockRejectedValueOnce(
      httpError(403, "ORIGIN_NOT_ALLOWED"),
    );
    await coordinator.restore();
    expect(api.refreshSession).toHaveBeenCalledTimes(3); // ORIGIN_NOT_ALLOWED: sin reintento
    expect(coordinator.getState().status).toBe("unavailable");
    api.refreshSession.mockRejectedValueOnce(httpError(401, "UNAUTHENTICATED"));
    await coordinator.restore();
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
      notice: "expired",
    });
  });

  it("403 CSRF_INVALID: un único reintento con CSRF nuevo", async () => {
    const { api, coordinator } = build();
    api.refreshSession
      .mockRejectedValueOnce(httpError(403, "CSRF_INVALID"))
      .mockResolvedValueOnce(session());
    api.getCsrfToken
      .mockResolvedValueOnce({ csrfToken: "viejo" })
      .mockResolvedValueOnce({ csrfToken: "nuevo" });
    await coordinator.restore();
    expect(api.refreshSession).toHaveBeenNthCalledWith(1, "viejo");
    expect(api.refreshSession).toHaveBeenNthCalledWith(2, "nuevo");
    expect(coordinator.getState().status).toBe("authenticated");
    // Si vuelve a fallar, no hay un tercer intento.
    const second = build();
    second.api.refreshSession.mockRejectedValue(httpError(403, "CSRF_INVALID"));
    await second.coordinator.restore();
    expect(second.api.refreshSession).toHaveBeenCalledTimes(2);
  });

  it("no hay temporizadores de renovación ni persistencia de tokens", async () => {
    jest.useFakeTimers();
    const setItem = jest.spyOn(Storage.prototype, "setItem");
    const cookie = jest.spyOn(document, "cookie", "set");
    try {
      const { coordinator } = build();
      await coordinator.login("a@example.test", "x");
      await coordinator.restore();
      expect(jest.getTimerCount()).toBe(0);
      expect(setItem).not.toHaveBeenCalled();
      expect(cookie).not.toHaveBeenCalled();
      expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    } finally {
      jest.useRealTimers();
      jest.restoreAllMocks();
    }
  });
});

describe("solicitudes protegidas", () => {
  it("ante 401 renueva una vez y repite solo si es seguro", async () => {
    const { api, coordinator } = build();
    await coordinator.login("a@example.test", "x");
    api.refreshSession.mockResolvedValue(session({ accessToken: "nuevo" }));
    const op = jest
      .fn()
      .mockRejectedValueOnce(httpError(401, "UNAUTHENTICATED"))
      .mockResolvedValueOnce("listo");
    await expect(coordinator.authorized(op)).resolves.toBe("listo");
    expect(op).toHaveBeenLastCalledWith("nuevo");

    const unsafe = jest
      .fn()
      .mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    await expect(
      coordinator.authorized(unsafe, { safeToRepeat: false }),
    ).rejects.toMatchObject({ status: 401 });
    expect(unsafe).toHaveBeenCalledTimes(1);
  });

  it("no entra en bucle: un segundo 401 tras renovar se propaga", async () => {
    const { api, coordinator } = build();
    await coordinator.login("a@example.test", "x");
    const op = jest.fn().mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    await expect(coordinator.authorized(op)).rejects.toMatchObject({
      status: 401,
    });
    expect(op).toHaveBeenCalledTimes(2);
    expect(api.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("sin sesión no llama a la red; 503 de la operación no cierra la sesión", async () => {
    const { coordinator } = build();
    await coordinator.login("a@example.test", "x");
    const op = jest
      .fn()
      .mockRejectedValue(httpError(503, "SERVICE_UNAVAILABLE"));
    await expect(coordinator.authorized(op)).rejects.toMatchObject({
      status: 503,
    });
    expect(coordinator.getState().status).toBe("authenticated");
    const fresh = build();
    await expect(
      fresh.coordinator.authorized(jest.fn()),
    ).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it("fetchIdentity consulta /me con Bearer y valida la respuesta", async () => {
    const { api, coordinator } = build();
    const { accessToken } = session({ accessToken: "tok-login" });
    api.login.mockResolvedValue(session({ accessToken }));
    await coordinator.login("a@example.test", "x");
    await expect(coordinator.fetchIdentity()).resolves.toEqual(identity);
    expect(api.getMe).toHaveBeenCalledWith("tok-login");
    api.getMe.mockResolvedValue({ user: { id: 1 } });
    await expect(coordinator.fetchIdentity()).rejects.toThrow("identidad");
  });
});

describe("cierre de sesión e invalidación de respuestas antiguas", () => {
  it("oculta lo privado al instante, espera la renovación en curso y revoca en el servidor", async () => {
    const bus = channelBus();
    const { api, coordinator } = build({ channel: bus.create() });
    await coordinator.login("a@example.test", "x");
    const gate = deferred<unknown>();
    api.refreshSession.mockImplementationOnce(
      () => gate.promise as Promise<never>,
    );
    const pending = coordinator.refresh().catch((e) => e);
    await flush();
    const closing = coordinator.logout();
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
    });
    await flush();
    expect(api.logout).not.toHaveBeenCalled(); // espera a la renovación en curso
    gate.resolve(session({ accessToken: "tarde" }));
    expect(await pending).toBeInstanceOf(StaleSessionError);
    await expect(closing).resolves.toEqual({ confirmed: true });
    expect(api.logout).toHaveBeenCalledWith("csrf-shared");
    // La respuesta tardía no restauró nada.
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
    });
    expect(bus.posted).toContainEqual({ type: "logged-out" });
  });

  it("logout no confirmado: informa, bloquea restauraciones y permite reintentar", async () => {
    const { api, coordinator } = build();
    await coordinator.login("a@example.test", "x");
    api.logout.mockRejectedValueOnce(httpError(503, "SERVICE_UNAVAILABLE"));
    await expect(coordinator.logout()).resolves.toEqual({ confirmed: false });
    expect(coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      notice: "logout-unconfirmed",
    });
    api.getCsrfToken.mockClear();
    await coordinator.restore();
    await expect(coordinator.refresh()).rejects.toBeInstanceOf(
      AuthRequiredError,
    );
    expect(api.refreshSession).not.toHaveBeenCalled();
    await expect(coordinator.retryLogout()).resolves.toEqual({
      confirmed: true,
    });
    expect(coordinator.getState().notice).toBeNull();
  });

  it("logout con CSRF rechazado reintenta una vez con un token nuevo; sin sesión cuenta como cerrado", async () => {
    const { api, coordinator } = build();
    await coordinator.login("a@example.test", "x");
    api.logout
      .mockRejectedValueOnce(httpError(403, "CSRF_INVALID"))
      .mockResolvedValueOnce(undefined);
    api.getCsrfToken.mockResolvedValue({ csrfToken: "fresco" });
    await expect(coordinator.logout()).resolves.toEqual({ confirmed: true });
    expect(api.logout).toHaveBeenLastCalledWith("fresco");

    const other = build();
    await other.coordinator.login("a@example.test", "x");
    other.api.logout.mockRejectedValue(httpError(401, "UNAUTHENTICATED"));
    await expect(other.coordinator.logout()).resolves.toEqual({
      confirmed: true,
    });
  });

  it("un inicio de sesión descarta la respuesta de una renovación anterior", async () => {
    const { api, coordinator } = build();
    await coordinator.login("a@example.test", "x");
    const gate = deferred<unknown>();
    api.refreshSession.mockImplementationOnce(
      () => gate.promise as Promise<never>,
    );
    const pending = coordinator.refresh().catch((e) => e);
    await flush();
    api.login.mockResolvedValue(
      session({ user: { ...identity, id: "u-2", fullName: "Otra Persona" } }),
    );
    const login = coordinator.login("b@example.test", "x");
    gate.resolve(session({ user: { ...identity, id: "u-1" } }));
    expect(await pending).toBeInstanceOf(StaleSessionError);
    await login;
    expect(coordinator.getState().user?.id).toBe("u-2");
  });
});

describe("eventos entre pestañas", () => {
  it("cierre de sesión e inicio de otra identidad se propagan sin secretos", async () => {
    const bus = channelBus();
    const a = build({ channel: bus.create() });
    const b = build({ channel: bus.create() });
    await b.coordinator.login("a@example.test", "secreto-no-compartir");
    await flush();
    await a.coordinator.login("a@example.test", "secreto-no-compartir");
    await flush();
    // El login de A avisó a B: B descarta su memoria y se restaurará con la cookie nueva.
    expect(b.coordinator.getState().status).toBe("initializing");
    await b.coordinator.restore();
    expect(b.coordinator.getState().status).toBe("authenticated");
    await a.coordinator.logout();
    await flush();
    expect(b.coordinator.getState()).toMatchObject({
      status: "unauthenticated",
      user: null,
    });
    const serialized = JSON.stringify(bus.posted);
    for (const secret of [
      "access-",
      "csrf-shared",
      "secreto-no-compartir",
      "u-1",
      "Persona",
    ])
      expect(serialized).not.toContain(secret);
    for (const message of bus.posted)
      expect(Object.keys(message as object)).toEqual(["type"]);
  });

  it("clearLocalState y dispose limpian sin llamar al servidor", async () => {
    const bus = channelBus();
    const { api, coordinator } = build({ channel: bus.create() });
    await coordinator.login("a@example.test", "x");
    const listener = jest.fn();
    const off = coordinator.subscribe(listener);
    coordinator.clearLocalState();
    expect(listener).toHaveBeenCalled();
    expect(coordinator.getState().status).toBe("unauthenticated");
    expect(api.logout).not.toHaveBeenCalled();
    off();
    coordinator.dispose();
  });
});
