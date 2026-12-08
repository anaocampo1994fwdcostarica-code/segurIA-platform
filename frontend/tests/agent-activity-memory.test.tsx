// Acciones de los agentes, aclaraciones, cálculo en el chat y memoria propia.
// Todos los datos son sintéticos.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ActivityLog from "../src/components/intelligence/ActivityLog";
import AnswerResult from "../src/components/intelligence/AnswerResult";
import MemoryPanel from "../src/components/intelligence/MemoryPanel";
import { useResource } from "../src/hooks/useResource";
import * as ai from "../src/services/intelligenceService";
import { ApiError } from "../src/services/api";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

type Operation = (token: string) => Promise<unknown>;
const authorized = jest.fn<Promise<unknown>, [Operation, object?]>();

beforeEach(() => {
  jest.resetAllMocks();
  authorized.mockImplementation((operation) => operation("token"));
  mockAuthHook.mockReturnValue({ authorized });
});

const answer: ai.Answer = {
  status: "insufficient_info",
  mode: "simulated",
  disclaimer: "Orientación sintética.",
  result: {
    points: [],
    notFound: [],
    needsConfirmation: ["¿A qué cobertura se refiere?"],
  },
};

describe("respuesta de un agente", () => {
  it("muestra acciones, aclaración sin repetirla y el cálculo determinista", async () => {
    const user = userEvent.setup();
    render(
      <AnswerResult
        answer={{
          ...answer,
          clarification: "¿A qué cobertura se refiere?",
          activity: [
            {
              tool: "calcular_estimacion",
              label: "Herramienta de cálculo ejecutada",
              agent: "cost_advisor",
            },
          ],
          calculation: {
            currency: "CRC",
            amount: "1000.00",
            deductibleApplied: "100.00",
            copayApplied: "90.00",
            excessOverLimit: "0.00",
            estimatedInsurer: "810.00",
            estimatedOutOfPocket: "190.00",
          },
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Se necesita una aclaración" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("¿A qué cobertura se refiere?")).toHaveLength(1);
    expect(
      screen.getByText(/calculada por el código de SegurIA/),
    ).toBeInTheDocument();
    expect(screen.getByText("CRC 810.00")).toBeInTheDocument();
    const summary = screen.getByText("Herramientas usadas (1)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    await user.click(summary);
    expect(screen.getByText("Herramienta de cálculo ejecutada")).toBeVisible();
    expect(screen.getByText("· CostAdvisor")).toBeInTheDocument();
    expect(
      screen.getByText("Modo simulado: no se consultó ningún modelo de IA"),
    ).toBeInTheDocument();
  });

  it("admite mensajes antiguos sin actividad, aclaración ni cálculo", () => {
    render(<AnswerResult answer={answer} />);
    expect(screen.queryByText(/Herramientas usadas/)).not.toBeInTheDocument();
    expect(screen.queryByText("Estimación de costo")).not.toBeInTheDocument();
    expect(
      screen.getByText("¿A qué cobertura se refiere?"),
    ).toBeInTheDocument();
  });
});

/** Valor junto a un término del resumen; null si la fila no aparece. */
const fact = (term: string) =>
  screen.queryByText(term, { selector: "dt" })?.nextElementSibling
    ?.textContent ?? null;

const citation = (id: string): ai.Citation => ({
  ref: id,
  type: "clause",
  id,
  quote: "Cita sintética.",
  title: "Cláusula sintética",
  pageNumber: 1,
  sectionRef: null,
  sourceUrl: null,
  verifiedAt: null,
});
const step = (tool: string, agent: string) => ({
  tool,
  label: "Acción sintética",
  agent,
});

describe("resumen verificable de la ejecución", () => {
  it("indica agentes, memoria, fuentes sin duplicados, modo y cierre", () => {
    render(
      <ActivityLog
        activity={[
          step("consultar_poliza", "seguro_chat"),
          step("consultar_memoria", "coverage_ai"),
          step("buscar_clausulas", "coverage_ai"),
        ]}
        mode="live"
        status="answered"
        stopReason="final"
        citations={[citation("a"), citation("a"), citation("b")]}
      />,
    );
    expect(
      screen.getByRole("group", { name: "Cómo se obtuvo esta respuesta" }),
    ).toBeInTheDocument();
    expect(fact("Agentes")).toBe("SeguroChat, CoverageAI");
    expect(fact("Memoria")).toBe("Consultó la memoria");
    expect(fact("Fuentes citadas")).toBe("2");
    expect(fact("Modo")).toBe("Real (con modelo de IA)");
    expect(fact("Cierre")).toBe("Respuesta completada");
  });

  it("cuenta el análisis anterior como memoria y distingue si no se consultó", () => {
    const { rerender } = render(
      <ActivityLog
        activity={[step("recuperar_analisis_anterior", "policy_reader")]}
        mode="simulated"
      />,
    );
    expect(fact("Agentes")).toBe("PolicyReader");
    expect(fact("Memoria")).toBe("Consultó la memoria");
    expect(fact("Modo")).toBe("Simulada (sin modelo de IA)");
    rerender(
      <ActivityLog
        activity={[step("consultar_poliza", "coverage_ai")]}
        mode="none"
        citations={[]}
      />,
    );
    expect(fact("Memoria")).toBe("No consultó la memoria");
    expect(fact("Fuentes citadas")).toBe("Ninguna");
    expect(fact("Modo")).toBe("Sin llamada a un modelo de IA");
  });

  it("no inventa datos que la respuesta no trae", () => {
    render(<ActivityLog mode="none" />);
    for (const term of ["Agentes", "Memoria", "Fuentes citadas", "Cierre"])
      expect(fact(term)).toBeNull();
    expect(screen.queryByText(/Herramientas usadas/)).not.toBeInTheDocument();
  });

  it.each<[ai.StopReason, string]>([
    ["clarification", "Pidió una aclaración"],
    ["abstention", "Se abstuvo"],
    ["step_limit", "Se detuvo en un límite de seguridad (pasos)"],
    ["tool_limit", "Se detuvo en un límite de seguridad (herramientas)"],
    ["time_limit", "Se detuvo en un límite de seguridad (tiempo)"],
    ["token_limit", "Se detuvo en un límite de seguridad (consumo)"],
    ["repetition_limit", "Se detuvo en un límite de seguridad (repetición)"],
    [
      "invalid_decisions",
      "Se detuvo en un límite de seguridad (decisiones no válidas)",
    ],
  ])("describe el cierre %s", (stopReason, text) => {
    render(<ActivityLog mode="live" stopReason={stopReason} />);
    expect(fact("Cierre")).toBe(text);
  });

  it("no presenta como completada una respuesta descartada por el validador", () => {
    render(
      <ActivityLog
        mode="live"
        status="blocked_by_validator"
        stopReason="final"
      />,
    );
    expect(fact("Cierre")).toBe("Terminó, pero el validador descartó el texto");
  });
});

const memory = (
  id: string,
  overrides: Partial<ai.AgentMemory> = {},
): ai.AgentMemory => ({
  id,
  agent: "coverage_ai",
  type: "episodic",
  policyId: "policy-1",
  policyVersionId: "version-1",
  claimTrackingId: null,
  createdAt: "2026-12-01T12:00:00.000Z",
  expiresAt: "2027-03-01T12:00:00.000Z",
  valid: true,
  content: { statements: ["Resumen sintético."], data: { secreto: "x" } },
  ...overrides,
});

function Panel() {
  const resource = useResource(ai.listMemories, "No pudimos cargar.");
  return <MemoryPanel memory={resource} />;
}

describe("memoria de los agentes", () => {
  it("lista con vigencia y resumen, y borra una y todas con confirmación", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.listMemories).mockResolvedValue({
      memories: [
        memory("m-1"),
        memory("m-2", {
          agent: "cost_advisor",
          valid: false,
          content: { topics: ["escenario de gasto"], statements: [] },
        }),
      ],
    });
    // Un 404 significa que ya no existe: se quita de la lista sin error.
    jest
      .mocked(ai.deleteMemory)
      .mockRejectedValue(new ApiError("http", "x", { status: 404 }));
    jest.mocked(ai.deleteAllMemories).mockResolvedValue(undefined);
    render(<Panel />);

    expect(await screen.findByText("Resumen sintético.")).toBeInTheDocument();
    expect(screen.getByText("Vigente")).toBeInTheDocument();
    expect(screen.getByText("Invalidada o vencida")).toBeInTheDocument();
    expect(screen.getByText("Temas: escenario de gasto")).toBeInTheDocument();
    expect(screen.queryByText(/secreto/)).not.toBeInTheDocument();

    const trigger = () =>
      screen.getByRole("button", { name: /^Borrar memoria de CoverageAI/ });
    await user.click(trigger());
    const cancel = screen.getByRole("button", { name: "Cancelar" });
    expect(cancel).toHaveFocus();
    await user.click(cancel);
    expect(trigger()).toHaveFocus();
    expect(ai.deleteMemory).not.toHaveBeenCalled();

    await user.click(trigger());
    await user.click(screen.getByRole("button", { name: "Confirmar borrado" }));
    expect(ai.deleteMemory).toHaveBeenCalledWith("token", "m-1");
    expect(await screen.findByText("Recuerdo borrado.")).toBeInTheDocument();
    expect(screen.queryByText("Resumen sintético.")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Borrar toda la memoria" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar borrado total" }),
    );
    expect(
      await screen.findByText("Los agentes no tienen memoria guardada."),
    ).toBeInTheDocument();
  });

  it("permite reintentar la carga y conserva la lista si falla el borrado", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.listMemories)
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue({ memories: [memory("m-1")] });
    jest.mocked(ai.deleteAllMemories).mockRejectedValue(new Error("sin red"));
    render(<Panel />);

    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await user.click(
      await screen.findByRole("button", { name: "Borrar toda la memoria" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar borrado total" }),
    );
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(
      within(
        screen.getByRole("list", { name: "Recuerdos guardados" }),
      ).getByText("Resumen sintético."),
    ).toBeInTheDocument();
  });
});
