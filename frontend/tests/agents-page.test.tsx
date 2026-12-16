import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import AgentsPage from "../src/pages/private/AgentsPage";
import {
  AGENTS,
  OPEN_FLOATING_CHAT_EVENT,
  agentPath,
} from "../src/components/agents/catalog";
import { build, identity, session } from "./helpers/auth";
import * as ai from "../src/services/intelligenceService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/intelligenceService");

async function renderCatalog() {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-own", fullName: "Persona", role: "insured" } }),
  );
  built.api.getMe.mockResolvedValue({ user: { ...identity, role: "insured" } });
  await built.coordinator.restore();
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter>
        <AgentsPage />
      </MemoryRouter>
    </AuthProvider>,
  );
  await screen.findByText("Aún no hay ejecuciones registradas.");
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ai.listInteractions).mockResolvedValue({ interactions: [] });
});

test("muestra el catálogo de ocho asistentes con su descripción, agente y destino", async () => {
  await renderCatalog();
  expect(
    AGENTS.map(({ title, description, name }) => [title, description, name]),
  ).toEqual([
    [
      "Analizar mi póliza",
      "Resume y explica las condiciones de su contrato.",
      "PolicyReader",
    ],
    [
      "Consultar coberturas y beneficios",
      "Identifica los servicios que cubre su seguro, límites y condiciones.",
      "CoverageAI",
    ],
    [
      "Exclusiones de mi seguro",
      "Muestra los servicios no cubiertos, restricciones y periodos de espera.",
      "ExclusionAI",
    ],
    [
      "Estimar costos",
      "Calcula cuánto podría cubrir el seguro y cuánto pagaría usted.",
      "CostAdvisor",
    ],
    [
      "Orientación de trámites",
      "Le guía en preautorizaciones, reembolsos y otros trámites.",
      "ClaimAssistant",
    ],
    [
      "Revisar mis documentos",
      "Verifica sus documentos y le indica qué falta.",
      "DocumentCheck",
    ],
    [
      "Resumen de mis finanzas",
      "Analiza con IA sus gastos, reembolsos y montos pendientes.",
      "FinancialInsights",
    ],
    [
      "Asistente de seguros",
      "Responde sus preguntas y le orienta en todo momento.",
      "SeguroChat",
    ],
  ]);
  expect(
    screen.getByRole("heading", { level: 1, name: "Asistentes de IA" }),
  ).toBeInTheDocument();
  expect(screen.getByText("✨ IA")).toBeInTheDocument();
  expect(
    screen.getByText(
      "Herramientas con inteligencia artificial que le ayudan a comprender, planificar y gestionar su seguro.",
    ),
  ).toBeInTheDocument();
  const directory = screen.getByRole("region", {
    name: "Asistentes disponibles",
  });
  expect(within(directory).getAllByRole("article")).toHaveLength(8);

  for (const agent of AGENTS) {
    expect(
      within(directory).getByRole("heading", { name: agent.title }),
    ).toBeInTheDocument();
    expect(within(directory).getByText(agent.description)).toBeInTheDocument();
    expect(
      within(directory).getByText(`Agente: ${agent.name}`),
    ).toBeInTheDocument();
    if (agent.id === "seguro_chat") {
      expect(
        within(directory).getByRole("button", {
          name: `Usar ${agent.title}`,
        }),
      ).toBeInTheDocument();
    } else {
      expect(
        within(directory).getByRole("link", {
          name: `Usar ${agent.title}`,
        }),
      ).toHaveAttribute("href", agentPath(agent.id));
    }
  }
});

test("el acceso a Asistente de seguros solicita abrir el chat flotante", async () => {
  await renderCatalog();
  const dispatch = jest.spyOn(window, "dispatchEvent");
  await userEvent.click(
    screen.getByRole("button", { name: "Usar Asistente de seguros" }),
  );
  expect(dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ type: OPEN_FLOATING_CHAT_EVENT }),
  );
});

test("el catálogo no ejecuta agentes y solo consulta ejecuciones recientes", async () => {
  await renderCatalog();
  expect(ai.listInteractions).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});
