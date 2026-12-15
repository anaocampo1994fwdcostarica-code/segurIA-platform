// Acciones de los agentes, aclaraciones, cálculo en el chat y memoria propia.
// Todos los datos son sintéticos.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ActivityLog from "../src/components/intelligence/ActivityLog";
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
      screen.getByText("Cómo se obtuvo esta respuesta"),
    ).toBeInTheDocument();
    expect(fact("Áreas que intervinieron")).toBe(
      "SegurIA Asistente, Análisis de coberturas",
    );
    expect(fact("Memoria")).toBe("Consultó la memoria");
    expect(fact("Fuentes citadas")).toBe("2");
    expect(fact("Modo")).toBe("Procesado con inteligencia artificial");
    expect(fact("Estado de la respuesta")).toBe("Respuesta completada");
  });

  it("cuenta el análisis anterior como memoria y distingue si no se consultó", () => {
    const { rerender } = render(
      <ActivityLog
        activity={[step("recuperar_analisis_anterior", "policy_reader")]}
        mode="simulated"
      />,
    );
    expect(fact("Áreas que intervinieron")).toBe("Lectura de su póliza");
    expect(fact("Memoria")).toBe("Consultó la memoria");
    expect(fact("Modo")).toBe("Simulado (no lo produjo un modelo de IA real)");
    rerender(
      <ActivityLog
        activity={[step("consultar_poliza", "coverage_ai")]}
        mode="none"
        citations={[]}
      />,
    );
    expect(fact("Memoria")).toBe("No consultó la memoria");
    expect(fact("Fuentes citadas")).toBe("Ninguna");
    expect(fact("Modo")).toBe("Preparado por SegurIA, sin modelo de IA");
  });

  it("no inventa datos que la respuesta no trae", () => {
    render(<ActivityLog mode="none" />);
    for (const term of [
      "Áreas que intervinieron",
      "Memoria",
      "Fuentes citadas",
      "Cierre",
    ])
      expect(fact(term)).toBeNull();
    expect(screen.queryByText(/Consultas realizadas/)).not.toBeInTheDocument();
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
    expect(fact("Estado de la respuesta")).toBe(text);
  });

  it("no presenta como completada una respuesta descartada por el validador", () => {
    render(
      <ActivityLog
        mode="live"
        status="blocked_by_validator"
        stopReason="final"
      />,
    );
    expect(fact("Estado de la respuesta")).toBe(
      "Terminó, pero el texto no superó la verificación",
    );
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

describe("lo que SegurIA recuerda", () => {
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
      screen.getByRole("button", {
        name: /^Borrar recuerdo de Análisis de coberturas/,
      });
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
      screen.getByRole("button", {
        name: "Borrar todo lo que SegurIA recuerda",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar borrado total" }),
    );
    expect(
      await screen.findByText(
        "SegurIA no tiene nada guardado de sus consultas.",
      ),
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
      await screen.findByRole("button", {
        name: "Borrar todo lo que SegurIA recuerda",
      }),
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
