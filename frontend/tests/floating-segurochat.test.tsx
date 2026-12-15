// Botón flotante de SeguroChat (ADR 0038, enmienda 1): montaje perezoso, consentimiento,
// foco, Escape, cambio de ruta y modo móvil. Datos sintéticos; servicios simulados.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import PrivateLayout from "../src/components/private/PrivateLayout";
import * as insurance from "../src/services/insuranceService";
import * as ai from "../src/services/intelligenceService";
import type { UserRole } from "../src/types/auth";
import { build, makeApi, session, user } from "./helpers/auth";
import { OPEN_FLOATING_CHAT_EVENT } from "../src/components/agents/catalog";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/notificationService", () => ({
  listNotifications: jest.fn().mockResolvedValue({ notifications: [] }),
}));

const setWidth = (width: number) =>
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });

async function renderShell(
  path = "/pagina",
  role: UserRole = "insured",
  fullName = user.fullName,
) {
  const api = makeApi();
  api.login.mockImplementation(async () =>
    session({ user: { ...user, role, fullName } }),
  );
  const { coordinator } = build({ api });
  await act(async () => {
    await coordinator.login("persona@example.test", "clave-sintetica-larga");
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider coordinator={coordinator}>
        <Routes>
          <Route element={<PrivateLayout />}>
            <Route path="*" element={<Link to="/otra">Otra pantalla</Link>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const consent = (granted: boolean) =>
  jest.mocked(ai.getAiConsent).mockResolvedValue({
    available: true,
    granted,
    document: { version: "synthetic-1", content: "texto" },
    decidedAt: null,
  } as never);
const trigger = () => screen.getByRole("button", { name: "Abrir SeguroChat" });
const noTrigger = () =>
  expect(screen.queryByRole("button", { name: "Abrir SeguroChat" })).toBeNull();
const dialog = () =>
  screen.queryByRole("dialog", { name: "Asistente de seguros" });
async function openChat(actor: ReturnType<typeof userEvent.setup>) {
  await actor.click(trigger());
  await screen.findByText("Todavía no tiene conversaciones.");
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  setWidth(1366);
  consent(true);
  jest.mocked(ai.listConversations).mockResolvedValue({ conversations: [] });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
});
afterAll(() => setWidth(1024));

it("no consulta nada hasta que se abre, y abrirlo no llama a la IA", async () => {
  const actor = userEvent.setup();
  await renderShell();
  expect(dialog()).toBeNull();
  for (const call of [
    ai.getAiConsent,
    ai.listConversations,
    insurance.listPolicies,
  ])
    expect(call).not.toHaveBeenCalled();

  await openChat(actor);
  const panel = within(dialog()!);
  expect(
    panel.getByText(/La aseguradora decide coberturas y pagos/),
  ).toBeInTheDocument();
  expect(
    panel.getByText("Tu asistente inteligente en seguros"),
  ).toBeInTheDocument();
  expect(
    panel.getAllByRole("button", { name: /Cerrar|Minimizar/ }),
  ).toHaveLength(2);
  expect(
    panel.getByRole("button", { name: "Cerrar SeguroChat" }),
  ).toHaveFocus();
  expect(
    panel.getByRole("button", { name: "Minimizar SeguroChat" }),
  ).toBeInTheDocument();
  expect(
    panel.getByRole("button", { name: "Mis conversaciones" }),
  ).toBeInTheDocument();
  expect(
    panel.getByRole("button", { name: "Nueva conversación" }),
  ).toBeInTheDocument();
  noTrigger();
  expect(ai.createConversation).not.toHaveBeenCalled();
  expect(ai.sendMessage).not.toHaveBeenCalled();
});

it("abre el chat cuando el catálogo solicita mostrar el flotante", async () => {
  await renderShell();
  act(() => {
    window.dispatchEvent(new Event(OPEN_FLOATING_CHAT_EVENT));
  });
  expect(
    await screen.findByRole("dialog", { name: "Asistente de seguros" }),
  ).toBeInTheDocument();
});

it("cerrar o Escape lo oculta, devuelve el foco y conserva lo cargado", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  await actor.click(screen.getByRole("button", { name: "Cerrar SeguroChat" }));
  expect(dialog()).toBeNull();
  expect(trigger()).toHaveFocus();

  await actor.click(trigger());
  await actor.keyboard("a");
  expect(dialog()).not.toBeNull();
  await actor.keyboard("{Escape}");
  expect(dialog()).toBeNull();
  expect(trigger()).toHaveFocus();
  expect(ai.listConversations).toHaveBeenCalledTimes(1);
});

it("minimizar devuelve el foco al botón y conserva el historial cargado", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  await actor.click(
    screen.getByRole("button", { name: "Minimizar SeguroChat" }),
  );
  expect(dialog()).toBeNull();
  expect(trigger()).toHaveFocus();
  await openChat(actor);
  expect(ai.listConversations).toHaveBeenCalledTimes(1);
});

it("saluda con el nombre de sesión y las sugerencias solo rellenan el campo", async () => {
  jest.mocked(insurance.listPolicies).mockResolvedValue({
    policies: [
      {
        id: "p1",
        policyType: "medical",
        policyNumberMasked: "***1",
        status: "active",
        currentVersion: {
          id: "v1",
          versionNumber: 1,
          effectiveFrom: "2026-12-14",
          status: "active",
          document: {
            id: "d1",
            category: "policy",
            filename: "poliza-medica-sintetica.pdf",
            sizeBytes: 100,
            sha256: "synthetic",
            createdAt: "2026-12-14T12:00:00.000Z",
          },
        },
      },
    ],
  } as never);
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      id: "p1",
      versions: [
        {
          id: "v1",
          versionNumber: 1,
          status: "active",
          effectiveFrom: "2026-12-14",
          document: {
            id: "d1",
            filename: "poliza-medica-sintetica.pdf",
            createdAt: "2026-12-14T12:00:00.000Z",
          },
        },
      ],
    },
  } as never);
  const actor = userEvent.setup();
  await renderShell("/pagina", "insured", "Daniela Prueba Sintética");
  await openChat(actor);
  const panel = within(dialog()!);
  expect(
    panel.getByRole("heading", { name: "¡Hola, Daniela!" }),
  ).toBeInTheDocument();
  expect(
    panel.getByText(
      "Estoy aquí para ayudarle a comprender su seguro, coberturas, costos y trámites.",
    ),
  ).toBeInTheDocument();
  expect(
    panel.getByRole("option", {
      name: "poliza-medica-sintetica.pdf · Confirmada · 14/12/2026",
    }),
  ).toBeInTheDocument();
  const suggestion = panel.getByRole("button", {
    name: "¿Cuánto pagaría por una consulta?",
  });
  await actor.click(suggestion);
  expect(panel.getByRole("textbox", { name: "Su mensaje" })).toHaveValue(
    "¿Cuánto pagaría por una consulta?",
  );
  expect(ai.createConversation).not.toHaveBeenCalled();
  expect(ai.sendMessage).not.toHaveBeenCalled();
});

it("Escape dentro del cajón de conversaciones solo cierra el cajón", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  const drawer = screen.getByRole("button", { name: "Mis conversaciones" });
  await actor.click(drawer);
  await actor.keyboard("{Escape}");
  expect(drawer).toHaveAttribute("aria-expanded", "false");
  expect(dialog()).not.toBeNull();
});

it("pide el mismo consentimiento y Escape en ese diálogo no cierra el chat", async () => {
  consent(false);
  jest.mocked(insurance.listPolicies).mockResolvedValue({
    policies: [
      {
        id: "p1",
        policyType: "medical",
        policyNumberMasked: "***1",
        currentVersion: null,
      },
    ],
  } as never);
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      id: "p1",
      versions: [
        {
          id: "v1",
          versionNumber: 1,
          status: "active",
          document: { filename: "a.pdf", createdAt: "2026-01-01" },
        },
      ],
    },
  } as never);
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  const question = await screen.findByRole("button", {
    name: "¿Qué cubre mi seguro?",
  });
  await waitFor(() => expect(question).toBeEnabled());
  await actor.click(question);
  expect(screen.getByRole("textbox", { name: "Su mensaje" })).toHaveValue(
    "¿Qué cubre mi seguro?",
  );
  await actor.click(screen.getByRole("button", { name: "Enviar consulta" }));
  const consentName = { name: /Autorización para utilizar/ };
  expect(screen.getByRole("dialog", consentName)).toBeInTheDocument();
  await actor.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", consentName)).toBeNull();
  expect(dialog()).not.toBeNull();
  expect(ai.createConversation).not.toHaveBeenCalled();
});

it("se cierra al cambiar de ruta", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  await actor.click(screen.getByRole("link", { name: "Otra pantalla" }));
  expect(dialog()).toBeNull();
  expect(trigger()).toBeInTheDocument();
});

it("si un enlace de dentro cambia de pantalla, el foco pasa al contenido", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  await actor.click(
    within(dialog()!).getByRole("link", { name: "Registre una póliza" }),
  );
  expect(dialog()).toBeNull();
  expect(screen.getByRole("main")).toHaveFocus();
});

it("no aparece en la página de SeguroChat ni para otros roles", async () => {
  const view = await renderShell("/asegurado/copilot");
  noTrigger();
  view.unmount();
  await renderShell("/pagina", "platform_admin");
  noTrigger();
});

it("en móvil es un enlace a la página y queda inerte con el menú abierto", async () => {
  setWidth(390);
  const actor = userEvent.setup();
  const { container } = await renderShell();
  expect(
    screen.getByRole("link", { name: "Abrir SeguroChat" }),
  ).toHaveAttribute("href", "/asegurado/copilot");
  const wrapper = container.querySelector(".floating-chat");
  expect(wrapper).not.toHaveAttribute("inert");
  await actor.click(screen.getByRole("button", { name: "Abrir menú" }));
  expect(wrapper).toHaveAttribute("inert");
});

it("al estrechar la ventana el chat abierto se descarta", async () => {
  const actor = userEvent.setup();
  await renderShell();
  await openChat(actor);
  act(() => {
    setWidth(390);
    window.dispatchEvent(new Event("resize"));
  });
  expect(dialog()).toBeNull();
  expect(
    screen.getByRole("link", { name: "Abrir SeguroChat" }),
  ).toBeInTheDocument();
});
