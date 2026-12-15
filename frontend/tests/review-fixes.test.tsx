// Lectura en voz alta al salir de la pantalla, enlaces públicos sin recarga, aseguradora no
// activa y cierre del panel móvil con el botón Atrás.
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import { SESSION_HINT_KEY } from "../src/auth/sessionHint";
import PrivateLayout from "../src/components/private/PrivateLayout";
import { AppRoutes } from "../src/routes/AppRoutes";
import { ApiError } from "../src/services/api";
import { getBusinessDashboard } from "../src/services/businessService";
import type { UserRole } from "../src/types/auth";
import { build, session } from "./helpers/auth";
import { installSpeechMock, makeVoice } from "./helpers/speechMock";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/businessService", () => ({
  getBusinessDashboard: jest.fn(),
}));

const businessMock = jest.mocked(getBusinessDashboard);
let speech: ReturnType<typeof installSpeechMock> | null = null;

function as(role: UserRole) {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-1", fullName: "Persona Sintética", role } }),
  );
  return built;
}

function renderApp(path: string, built = build()) {
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
  return built;
}

beforeEach(() => {
  window.localStorage.clear();
  globalThis.fetch = jest.fn(() => Promise.reject(new Error("sin red")));
  businessMock.mockReset();
});
afterEach(() => {
  speech?.restore();
  speech = null;
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1024,
  });
});

async function startReading(actor: ReturnType<typeof userEvent.setup>) {
  await actor.click(
    screen.getByRole("button", { name: "Abrir menú de accesibilidad" }),
  );
  await actor.click(screen.getByRole("button", { name: "Reproducir" }));
  expect(screen.getByText("Lectura en curso.")).toBeInTheDocument();
  await actor.keyboard("{Escape}");
}

/** Detenida: se canceló la síntesis y un fin tardío no encola nada más. */
function expectStopped(cancelledBefore: number) {
  expect(speech!.synth.cancel.mock.calls.length).toBeGreaterThan(
    cancelledBefore,
  );
  const spoken = speech!.spoken.length;
  act(() => speech!.finishCurrent());
  expect(speech!.spoken).toHaveLength(spoken);
  expect(screen.getByText("Lectura detenida.")).toBeInTheDocument();
}

describe("lectura en voz alta", () => {
  beforeEach(() => {
    speech = installSpeechMock([makeVoice("Local", "es-CR")]);
  });

  it("se detiene al cambiar de ruta", async () => {
    const actor = userEvent.setup();
    renderApp("/");
    await startReading(actor);
    const cancelled = speech!.synth.cancel.mock.calls.length;
    await actor.click(screen.getByRole("link", { name: "Estado técnico" }));
    expectStopped(cancelled);
  });

  it("se detiene al cerrar sesión aunque la ruta no cambie", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const actor = userEvent.setup();
    renderApp("/", as("insured"));
    await screen.findByRole("link", { name: "Ir a mi panel" });
    await startReading(actor);
    const cancelled = speech!.synth.cancel.mock.calls.length;
    await actor.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await screen.findByText("Su sesión se cerró.");
    expectStopped(cancelled);
  });
});

describe("enlaces públicos sin recarga", () => {
  it("carrusel, pie y soluciones navegan conservando la sesión", async () => {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
    const actor = userEvent.setup();
    const built = renderApp("/", as("insured"));
    await screen.findByRole("link", { name: "Ir a mi panel" });

    await actor.click(screen.getByRole("link", { name: "Seguro médico" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Seguro médico" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveFocus();

    // Del detalle a una sección de la landing: llega con el foco en ella.
    await actor.click(
      screen.getByRole("link", { name: "Confianza y responsabilidad" }),
    );
    expect(document.getElementById("confianza")).toHaveFocus();

    await actor.click(screen.getByRole("link", { name: "Más información" }));
    await actor.click(screen.getByRole("link", { name: "Volver a SegurIA" }));
    await actor.click(screen.getAllByRole("link", { name: /Conocer más/ })[0]!);
    expect(
      screen.getByRole("link", { name: "Ir a mi panel" }),
    ).toBeInTheDocument();
    expect(built.api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(built.api.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("Volver al inicio desde el registro y los accesos usan el router", async () => {
    const actor = userEvent.setup();
    renderApp("/");
    await actor.click(
      within(
        screen.getByRole("group", { name: "Acceso de usuarios" }),
      ).getByRole("link", { name: "Inicio de sesión" }),
    );
    expect(
      screen.getByRole("heading", { name: "Iniciar sesión" }),
    ).toBeInTheDocument();
  });
});

describe("SegurIA Business sin aseguradora activa", () => {
  it("muestra el aviso profesional ante ORGANIZATION_REQUIRED y permite reintentar", async () => {
    businessMock.mockRejectedValue(
      new ApiError("http", "texto del servidor", {
        status: 403,
        code: "ORGANIZATION_REQUIRED",
      }),
    );
    renderApp("/aseguradora", as("insurer_manager"));
    expect(
      await screen.findByText(/no está asociada a una aseguradora activa/),
    ).toBeInTheDocument();
    expect(screen.queryByText("texto del servidor")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Volver a comprobar" }));
    expect(businessMock).toHaveBeenCalledTimes(2);
  });

  it("otro 403 sigue mostrándose como error con reintento", async () => {
    businessMock.mockRejectedValue(
      new ApiError("http", "x", { status: 403, code: "FORBIDDEN" }),
    );
    renderApp("/aseguradora", as("insurer_manager"));
    expect(
      await screen.findByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/no está asociada a una aseguradora activa/),
    ).not.toBeInTheDocument();
  });
});

describe("panel móvil", () => {
  it("se cierra al volver atrás y no reaparece", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });
    const built = as("insured");
    await act(async () => {
      await built.coordinator.restore();
    });
    function History() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate(-1)}>
            Atrás
          </button>
          <button type="button" onClick={() => navigate(1)}>
            Adelante
          </button>
        </>
      );
    }
    render(
      <AuthProvider coordinator={built.coordinator}>
        <MemoryRouter
          initialEntries={["/asegurado", "/asegurado/polizas"]}
          initialIndex={1}
        >
          <History />
          <Routes>
            <Route element={<PrivateLayout />}>
              <Route path="*" element={<p>Contenido</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    const actor = userEvent.setup();
    await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveFocus();
    expect(document.body.style.overflow).toBe("");

    await actor.click(screen.getByRole("button", { name: "Adelante" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
