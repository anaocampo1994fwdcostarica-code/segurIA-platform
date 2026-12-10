import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import AiEngineOverview from "../src/components/platform/AiEngineOverview";
import {
  getAiEngineOverview,
  type AiEngineAgent,
  type AiEngineOverview as Overview,
} from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/platformService", () => ({
  getAiEngineOverview: jest.fn(),
}));

const getMock = jest.mocked(getAiEngineOverview);

const empty = (agent: string, label: string): AiEngineAgent => ({
  agent,
  label,
  kind: "model",
  runs: 0,
  succeeded: 0,
  failed: 0,
  successRate: null,
  origin: { live: 0, simulated: 0 },
  durationMs: { p50: null, p95: null },
  tokens: { input: 0, output: 0 },
  costUsd: "0.000000",
  stopReasons: {},
  errorCodes: [],
  tools: [],
  jobs: { byStatus: {}, skipReasons: {}, byTrigger: {} },
});

const overview = (days: 1 | 7 | 30 = 7): Overview => ({
  windowDays: days,
  provider: { configured: "deepseek", mode: "live" },
  budget: {
    limitUsd: "5.00",
    committedUsd: "1.25",
    remainingUsd: "3.75",
    autoReservePct: 20,
  },
  queue: {
    queued: 2,
    running: 1,
    orphanedRecovered: 0,
    oldestQueuedAgeSec: 30,
  },
  agents: [
    {
      ...empty("policy_reader", "PolicyReader"),
      runs: 10,
      succeeded: 8,
      failed: 2,
      origin: { live: 7, simulated: 3 },
      durationMs: { p50: 1200, p95: 4800 },
      tokens: { input: 5000, output: 900 },
      costUsd: "0.420000",
      stopReasons: { final: 8, step_limit: 2 },
      errorCodes: [{ code: "AI_PROVIDER_ERROR", count: 2 }],
      tools: [{ tool: "leer_paginas", calls: 25, failed: 1 }],
    },
    empty("seguro_chat", "SeguroChat"),
  ],
  privacy: "Sin contenido de documentos, conversaciones, memoria ni prompts.",
});

function renderPanel() {
  const value = {
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <AiEngineOverview />
    </AuthContext.Provider>,
  );
}

beforeEach(() => getMock.mockReset());

test("muestra carga y luego los datos reales de cada agente", async () => {
  getMock.mockResolvedValue(overview());
  renderPanel();
  expect(
    screen.getByRole("status", {
      name: "Cargando el motor de inteligencia artificial",
    }),
  ).toBeInTheDocument();

  const heading = await screen.findByRole("heading", {
    name: "Lector de pólizas",
  });
  const card = within(heading.closest("li")!);
  expect(card.getByText("Con incidencias")).toBeInTheDocument();
  expect(
    card.getByText(/Extrae las cláusulas verificables/),
  ).toBeInTheDocument();
  expect(card.getByText(/^1\D?200 ms \/ 4\D?800 ms$/)).toBeInTheDocument();
  expect(card.getByText(/Real: 7 · Simulado: 3/)).toBeInTheDocument();
  expect(card.getByText(/^USD\s0,420000$/)).toBeInTheDocument();
  expect(card.getByText(/^USD\s3,75$/)).toBeInTheDocument();
  expect(card.getByText("AI_PROVIDER_ERROR")).toBeInTheDocument();
  expect(card.getByText("leer_paginas")).toBeInTheDocument();
  expect(card.getByText(/Límite de pasos: 2/)).toBeInTheDocument();
  expect(card.getByText(/80 %/)).toBeInTheDocument();
  expect(screen.getByText(/Sin contenido de documentos/)).toBeInTheDocument();
});

test("un agente sin ejecuciones muestra «Sin datos», no cifras de relleno", async () => {
  getMock.mockResolvedValue(overview());
  renderPanel();
  const heading = await screen.findByRole("heading", {
    name: "Asistente conversacional",
  });
  const card = within(heading.closest("li")!);
  expect(card.getByText("Sin actividad")).toBeInTheDocument();
  expect(card.getByText("0 / 0 (Sin datos)")).toBeInTheDocument();
  expect(card.getByText("Sin datos / Sin datos")).toBeInTheDocument();
  expect(card.getAllByText("Sin datos").length).toBeGreaterThanOrEqual(5);
});

test("cambiar el periodo consulta la API con el valor elegido", async () => {
  const user = userEvent.setup();
  getMock.mockImplementation(async (_token, days) => overview(days));
  renderPanel();
  await screen.findByRole("heading", { name: "Lector de pólizas" });
  expect(getMock).toHaveBeenLastCalledWith("synthetic-token", 7);
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Periodo" }),
    "30",
  );
  await screen.findByRole("heading", { name: "Lector de pólizas" });
  expect(getMock).toHaveBeenLastCalledWith("synthetic-token", 30);
});

test("muestra el error con reintento", async () => {
  const user = userEvent.setup();
  getMock.mockRejectedValueOnce(new Error("fallo"));
  getMock.mockResolvedValue(overview());
  renderPanel();
  await user.click(await screen.findByRole("button", { name: /reintentar/i }));
  expect(
    await screen.findByRole("heading", { name: "Lector de pólizas" }),
  ).toBeInTheDocument();
});

test("sin agentes devuelve un estado vacío", async () => {
  getMock.mockResolvedValue({ ...overview(), agents: [] });
  renderPanel();
  expect(await screen.findByText(/no devolvió agentes/)).toBeInTheDocument();
});
