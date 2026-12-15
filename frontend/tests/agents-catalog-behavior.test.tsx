// Página de cada agente (ADR 0038, enmienda 1): qué carga, qué acciones tiene según la
// autorización de IA y los datos propios, y cómo se presentan los resultados y los errores.
// Datos sintéticos; los servicios están simulados.
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AgentPage from "../src/pages/private/AgentPage";
import AgentsPage from "../src/pages/private/AgentsPage";
import { AuthProvider } from "../src/auth/AuthContext";
import { build, identity, session } from "./helpers/auth";
import * as ai from "../src/services/intelligenceService";
import * as insurance from "../src/services/insuranceService";
import * as insights from "../src/services/insightsService";
import * as claims from "../src/services/claimsService";
import * as finance from "../src/services/financeService";
import * as costs from "../src/services/costService";
import { findAgent } from "../src/components/agents/catalog";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/insightsService");
jest.mock("../src/services/claimsService");
jest.mock("../src/services/financeService");
jest.mock("../src/services/costService");

const target = { policyId: "policy-own", versionId: "version-own" };
const policy = {
  id: target.policyId,
  policyType: "medical" as const,
  policyNumberMasked: "***123",
  startDate: null,
  endDate: null,
  renewalDate: null,
  insurerName: "Aseguradora",
  status: "active",
  currentVersion: {
    id: target.versionId,
    versionNumber: 1,
    effectiveFrom: null,
    status: "active",
    document: {
      id: "doc",
      category: "policy",
      filename: "demo.pdf",
      sizeBytes: 10,
      sha256: "hash",
      createdAt: "2026-01-01",
    },
  },
  createdAt: "2026-01-01",
};
const claim = {
  id: "claim-1",
  title: "Reembolso sintético",
  eventDate: "2026-12-01",
};
const expense = { id: "expense-1" };

const consent = (granted: boolean, available = true) =>
  jest.mocked(ai.getAiConsent).mockResolvedValue({
    available,
    granted,
    document: { version: "1", content: "texto" },
    decidedAt: null,
  } as never);

const IDS: Record<string, string> = {
  PolicyReader: "policy_reader",
  CoverageAI: "coverage_ai",
  ExclusionAI: "exclusion_ai",
  CostAdvisor: "cost_advisor",
  ClaimAssistant: "claim_assistant",
  DocumentCheck: "document_check",
  FinancialInsights: "financial_insights",
};

async function renderAt(path: string) {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-own", fullName: "Persona", role: "insured" } }),
  );
  built.api.getMe.mockResolvedValue({ user: { ...identity, role: "insured" } });
  await built.coordinator.restore();
  return render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/asegurado/agentes" element={<AgentsPage />} />
          <Route path="/asegurado/agentes/:agentId" element={<AgentPage />} />
          <Route path="/asegurado/copilot" element={<h1>Conversación</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}
async function renderAgent(name: string) {
  await renderAt(`/asegurado/agentes/${IDS[name]}`);
  await screen.findByRole("region", { name: findAgent(IDS[name])?.title });
}
/** Llamadas que crean o ejecutan algo con IA: ninguna carga debe usarlas. */
const aiCalls = () => [
  ai.analyzePolicy,
  ai.askCoverage,
  ai.askExclusions,
  ai.explainPolicy,
  ai.createConversation,
  ai.sendMessage,
  insights.refreshClaimInsights,
  insights.requestFinanceInsights,
];
const card = (name: string) =>
  screen.getByRole("region", { name: findAgent(IDS[name])?.title });
const run = async (name: string, button = "Ejecutar") => {
  await waitFor(() =>
    expect(
      within(card(name)).getByRole("button", { name: button }),
    ).toBeEnabled(),
  );
  await userEvent.click(
    within(card(name)).getByRole("button", { name: button }),
  );
};
const view = (status: string, data: unknown, extra: object = {}) =>
  ({
    kind: "x",
    status,
    reason: null,
    data,
    generatedAt: "2026-12-10T10:00:00.000Z",
    mode: "simulated",
    stale: false,
    canRequest: true,
    ...extra,
  }) as never;

const costSetup = {
  policyId: target.policyId,
  versionId: target.versionId,
  readable: true,
  demo: false,
  currency: "CRC" as const,
  documentData: null,
  validity: null,
  analysis: { status: "succeeded", confirmed: false },
  networks: false,
  services: [
    {
      key: "cirugia",
      name: "Cirugía",
      page: 4,
      optional: false,
      limit: null,
    },
  ],
};
const costResolution = {
  ready: true,
  partial: false,
  conditions: [],
  missing: [],
  warnings: [],
  calculation: null,
  serviceName: "Cirugía",
  currency: "CRC" as const,
};
beforeEach(() => {
  jest.resetAllMocks();
  consent(true);
  jest.mocked(ai.listInteractions).mockResolvedValue({ interactions: [] });
  jest
    .mocked(insurance.listPolicies)
    .mockResolvedValue({ policies: [policy] } as never);
  jest.mocked(insurance.getPolicy).mockResolvedValue({
    policy: {
      ...policy,
      policyNumber: null,
      versions: [policy.currentVersion],
    },
  } as never);
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [] } as never);
  jest
    .mocked(finance.listExpenses)
    .mockResolvedValue({ expenses: [] } as never);
  jest.mocked(costs.getCostSetup).mockResolvedValue(costSetup);
  jest.mocked(costs.getCostConditions).mockResolvedValue(costResolution);
  jest
    .mocked(costs.getCostHistory)
    .mockResolvedValue({ calculated: [], incomplete: [] });
});

describe("montar una página de agente", () => {
  test.each(Object.keys(IDS))(
    "%s: un solo h1, sin ejecutar nada y cargando solo sus datos",
    async (name) => {
      await renderAgent(name);
      await screen.findByText("Aún no hay ejecuciones registradas.");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        findAgent(IDS[name])?.title ?? "",
      );
      expect(
        screen.getByText(`Agente: ${findAgent(IDS[name])?.name}`),
      ).toBeInTheDocument();
      expect(screen.queryByRole("main")).toBeNull();
      for (const call of aiCalls()) expect(call).not.toHaveBeenCalled();
      expect(costs.calculateCost).not.toHaveBeenCalled();
      const usesPolicy = [
        "PolicyReader",
        "CoverageAI",
        "ExclusionAI",
        "CostAdvisor",
      ].includes(name);
      const usesClaims = ["ClaimAssistant", "DocumentCheck"].includes(name);
      expect(jest.mocked(insurance.listPolicies).mock.calls).toHaveLength(
        usesPolicy ? 1 : 0,
      );
      expect(jest.mocked(claims.listClaims).mock.calls).toHaveLength(
        usesClaims ? 1 : 0,
      );
      expect(jest.mocked(finance.listExpenses).mock.calls).toHaveLength(
        name === "FinancialInsights" ? 1 : 0,
      );
      expect(
        screen.getByRole("link", { name: "Asistentes de IA" }),
      ).toHaveAttribute("href", "/asegurado/agentes");
    },
  );

  test("seguro_chat redirige a la conversación", async () => {
    await renderAt("/asegurado/agentes/seguro_chat");
    expect(
      await screen.findByRole("heading", { name: "Conversación" }),
    ).toBeInTheDocument();
  });

  test("un agente desconocido redirige al catálogo", async () => {
    await renderAt("/asegurado/agentes/no-existe");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Asistentes de IA",
      }),
    ).toBeInTheDocument();
  });
});

describe("según la autorización de IA", () => {
  test.each([
    ["PolicyReader", "Leer mi póliza"],
    ["CoverageAI", "Ejecutar"],
  ])("sin autorizar IA, %s no se ejecuta", async (name, button) => {
    consent(false);
    await renderAgent(name);
    expect(
      await screen.findByRole("heading", { name: "Autorización para usar IA" }),
    ).toBeInTheDocument();
    expect(
      within(card(name)).getByRole("button", { name: button }),
    ).toBeDisabled();
  });

  test("CostAdvisor calcula sin autorización de IA", async () => {
    consent(false);
    await renderAgent("CostAdvisor");
    expect(
      await screen.findByRole("button", { name: "Calcular estimación" }),
    ).toBeInTheDocument();
  });

  test("si la autorización no está disponible lo avisa y bloquea las consultas nuevas", async () => {
    consent(false, false);
    await renderAgent("ExclusionAI");
    expect(
      await screen.findByText(
        /no está disponible, por lo que no se pueden hacer consultas nuevas/,
      ),
    ).toBeInTheDocument();
    expect(
      within(card("ExclusionAI")).getByRole("button", { name: "Ejecutar" }),
    ).toBeDisabled();
  });
});

describe("según los datos propios", () => {
  test.each(["ClaimAssistant", "DocumentCheck"])(
    "sin trámites, %s no se ejecuta y guía al módulo",
    async (name) => {
      await renderAgent(name);
      expect(
        await within(card(name)).findByRole("link", { name: "Mis reembolsos" }),
      ).toHaveAttribute("href", "/asegurado/reembolsos");
      expect(
        within(card(name)).getByRole("button", { name: "Ejecutar" }),
      ).toBeDisabled();
    },
  );

  test("sin gastos, FinancialInsights no se ejecuta y guía al módulo", async () => {
    await renderAgent("FinancialInsights");
    const finances = within(card("FinancialInsights"));
    expect(
      await finances.findByText(/Aún no hay movimientos registrados/),
    ).toBeInTheDocument();
    expect(
      finances.getByRole("link", { name: "Mis finanzas" }),
    ).toHaveAttribute("href", "/asegurado/finanzas");
    expect(finances.getByRole("button", { name: "Ejecutar" })).toBeDisabled();
  });

  test("con gastos propios cuenta los movimientos", async () => {
    jest
      .mocked(finance.listExpenses)
      .mockResolvedValue({ expenses: [expense, expense] } as never);
    await renderAgent("FinancialInsights");
    expect(
      await screen.findByText(/2 movimientos propios disponibles/),
    ).toBeInTheDocument();
  });

  test("con trámites propios los ofrece y no muestra la guía", async () => {
    jest
      .mocked(claims.listClaims)
      .mockResolvedValue({ claims: [claim] } as never);
    await renderAgent("DocumentCheck");
    expect(
      await screen.findByRole("option", {
        name: /Reembolso sintético · 2026-12-01/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Mis reembolsos" })).toBeNull();
  });

  test.each([
    ["DocumentCheck", "trámites"],
    ["FinancialInsights", "gastos"],
  ])("si falla la carga de %s permite reintentar", async (name, what) => {
    jest.mocked(claims.listClaims).mockRejectedValueOnce(new Error("x"));
    jest.mocked(finance.listExpenses).mockRejectedValueOnce(new Error("x"));
    await renderAgent(name);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `No pudimos cargar sus ${what}.`,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  test("sin póliza propia PolicyReader lo indica y no se ejecuta", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [] } as never);
    await renderAgent("PolicyReader");
    expect(
      await screen.findByText("Aún no hay pólizas registradas para consultar."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Seleccione una póliza propia\./),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Leer mi póliza" });
    expect(button).toBeDisabled();
    // Aunque se fuerce el envío, sin póliza no se llama a la IA.
    fireEvent.submit(button.closest("form")!);
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
  });

  test("sin póliza propia CostAdvisor no consulta datos", async () => {
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [] } as never);
    await renderAgent("CostAdvisor");
    expect(
      await screen.findByText("Seleccione una póliza propia."),
    ).toBeInTheDocument();
    expect(costs.getCostSetup).not.toHaveBeenCalled();
  });
});

describe("PolicyReader", () => {
  const analysis = (overrides: object = {}) =>
    ({
      status: "succeeded",
      mode: "simulated",
      analyzedAt: "2026-12-10T10:00:00.000Z",
      summary: [
        { statement: "Cobertura de hospitalización", pages: [2, 3] },
        { statement: "Sin páginas", pages: [] },
      ],
      clauses: [
        {
          id: "c1",
          title: "Hospitalización",
          quote: "Se cubre la hospitalización",
          pageNumber: 2,
          sectionRef: "3.1",
          quoteVerified: true,
        },
        {
          id: "c2",
          title: "No verificada",
          quote: "x",
          pageNumber: 9,
          sectionRef: null,
          quoteVerified: false,
        },
      ],
      ...overrides,
    }) as never;

  test("lee la póliza propia y muestra resumen con páginas, solo citas verificadas y el enlace al análisis", async () => {
    jest.mocked(ai.analyzePolicy).mockResolvedValue(analysis());
    await renderAgent("PolicyReader");
    await run("PolicyReader", "Leer mi póliza");
    expect(
      await screen.findByText(/Cobertura de hospitalización · Páginas 2, 3/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Sin páginas · Páginas No consta/),
    ).toBeInTheDocument();
    const citations = within(
      screen.getByRole("list", { name: "Citas verificadas" }),
    );
    expect(
      citations.getByText(
        /Hospitalización: Se cubre la hospitalización · Página 2 · 3\.1/,
      ),
    ).toBeInTheDocument();
    expect(citations.queryByText(/No verificada/)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Ver análisis completo" }),
    ).toHaveAttribute("href", `/asegurado/polizas/${target.policyId}/analisis`);
    expect(ai.analyzePolicy).toHaveBeenCalledWith(
      expect.any(String),
      target,
      false,
    );
  });

  test("sin citas verificables lo dice y, si requiere revisión, no ofrece el análisis completo", async () => {
    jest
      .mocked(ai.analyzePolicy)
      .mockResolvedValue(
        analysis({ status: "needs_review", mode: null, clauses: [] }),
      );
    await renderAgent("PolicyReader");
    await run("PolicyReader", "Leer mi póliza");
    expect(
      await screen.findByText(
        "No se encontró una cita verificable para mostrar.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Estado: Requiere su revisión/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Cálculo sin modelo/)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Ver análisis completo" }),
    ).toBeNull();
  });

  test("con IA autorizada explica la lectura a pedido, por tema, con página y como simulado", async () => {
    jest.mocked(ai.analyzePolicy).mockResolvedValue(analysis());
    jest.mocked(ai.explainPolicy).mockResolvedValue({
      status: "answered",
      mode: "simulated",
      points: [
        { topic: "you_pay", statement: "Paga un deducible.", pages: [3] },
      ],
      disclaimer: "La aseguradora decide.",
    });
    await renderAgent("PolicyReader");
    await run("PolicyReader", "Leer mi póliza");
    expect(ai.explainPolicy).not.toHaveBeenCalled();
    await userEvent.click(
      await within(card("PolicyReader")).findByRole("button", {
        name: "Explicar mi póliza en lenguaje sencillo (IA)",
      }),
    );
    const panel = within(card("PolicyReader"));
    expect(
      await panel.findByRole("heading", { name: "Cuánto paga usted" }),
    ).toBeInTheDocument();
    expect(
      panel.getByText("Paga un deducible. (página 3)"),
    ).toBeInTheDocument();
    expect(panel.getByText("Resultado simulado")).toBeInTheDocument();
  });

  test("si la lectura falla avisa y no muestra resultado", async () => {
    jest.mocked(ai.analyzePolicy).mockRejectedValue(new Error("synthetic"));
    await renderAgent("PolicyReader");
    await run("PolicyReader", "Leer mi póliza");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos leer la póliza.",
    );
    expect(screen.queryByRole("heading", { name: /^Resultado:/ })).toBeNull();
  });
});

describe("CoverageAI y ExclusionAI", () => {
  const point = { statement: "Se cubre la hospitalización", citations: [] };

  test("CoverageAI envía la pregunta propia y muestra abstención, modo y fecha", async () => {
    jest.mocked(ai.askCoverage).mockResolvedValue({
      status: "insufficient_info",
      mode: "simulated",
      result: { points: [], notFound: [], needsConfirmation: [] },
    } as never);
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [
        {
          id: "1",
          agent: "coverage_ai",
          status: "insufficient_info",
          mode: "simulated",
          model: null,
          promptVersion: "v1",
          createdAt: "2026-12-10T10:00:00.000Z",
        },
      ],
    } as never);
    await renderAgent("CoverageAI");
    await userEvent.type(
      screen.getByLabelText("Pregunta sobre su póliza"),
      "¿Qué cubre mi póliza?",
    );
    await run("CoverageAI");
    expect(
      await screen.findByText(/Información insuficiente; se abstuvo/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Resultado simulado/)).toBeInTheDocument();
    expect(screen.queryByText(/Fecha no disponible/)).toBeNull();
    expect(ai.askCoverage).toHaveBeenCalledWith(
      expect.any(String),
      target,
      "¿Qué cubre mi póliza?",
    );
  });

  test("el resultado aparece dentro de la tarjeta del agente y la pantalla se desplaza a él", async () => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    jest.mocked(ai.askExclusions).mockResolvedValue({
      status: "answered",
      mode: "simulated",
      result: { points: [point], notFound: [], needsConfirmation: [] },
    } as never);
    await renderAgent("ExclusionAI");
    await userEvent.type(
      within(card("ExclusionAI")).getByLabelText("Pregunta sobre su póliza"),
      "¿Qué excluye?",
    );
    await run("ExclusionAI");
    expect(
      await within(card("ExclusionAI")).findByRole("heading", {
        name: "Resultado: Exclusiones de mi seguro",
      }),
    ).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  test("ExclusionAI consulta exclusiones con la pregunta y muestra lo no encontrado", async () => {
    jest.mocked(ai.askExclusions).mockResolvedValue({
      status: "answered",
      mode: "simulated",
      result: {
        points: [point],
        notFound: ["cirugía estética"],
        needsConfirmation: [],
      },
      disclaimer: "Orientación informativa.",
    } as never);
    await renderAgent("ExclusionAI");
    await userEvent.type(
      within(card("ExclusionAI")).getByLabelText("Pregunta sobre su póliza"),
      "¿Qué excluye?",
    );
    await run("ExclusionAI");
    expect(
      await screen.findByText(
        "No encontrado en el documento: cirugía estética",
      ),
    ).toBeInTheDocument();
    expect(ai.askExclusions).toHaveBeenCalledWith(
      expect.any(String),
      target,
      "¿Qué excluye?",
    );
    expect(ai.askCoverage).not.toHaveBeenCalled();
  });

  test("si la consulta falla avisa sin inventar respuesta", async () => {
    jest.mocked(ai.askCoverage).mockRejectedValue(new Error("synthetic"));
    await renderAgent("CoverageAI");
    await userEvent.type(
      within(card("CoverageAI")).getByLabelText("Pregunta sobre su póliza"),
      "¿Qué cubre?",
    );
    await run("CoverageAI");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos consultar su póliza.",
    );
  });
});

describe("CostAdvisor", () => {
  const record = (extra: object) => ({
    ...costResolution,
    id: "r1",
    createdAt: "2026-12-14T12:00:00.000Z",
    ...extra,
  });
  async function submitCost(amount = "2000000") {
    const panel = card("CostAdvisor");
    await userEvent.type(
      await within(panel).findByLabelText(/Costo del servicio/),
      amount,
    );
    const button = within(panel).getByRole("button", {
      name: "Calcular estimación",
    });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
  }

  test("usa los datos y el cálculo de Estimar costos, sin la estimación anterior", async () => {
    jest.mocked(costs.calculateCost).mockResolvedValue(
      record({
        status: "calculated",
        calculation: {
          currency: "CRC",
          modality: "in",
          amount: "2000000.00",
          recognizedAmount: "2000000.00",
          advance: null,
          insurerPays: "1732500.00",
          patientPays: "267500.00",
          lines: [{ key: "deductible", amount: "75000.00" }],
          share: 87,
        },
      }) as never,
    );
    await renderAgent("CostAdvisor");
    await submitCost();
    const panel = card("CostAdvisor");
    expect(
      await within(panel).findByText(/Estimación orientativa/),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(/mismo cálculo que Estimar costos/),
    ).toBeInTheDocument();
    expect(costs.getCostSetup).toHaveBeenCalledWith(
      expect.any(String),
      target.policyId,
      target.versionId,
    );
    expect(costs.calculateCost).toHaveBeenCalledWith(
      expect.any(String),
      target.policyId,
      expect.objectContaining({ amount: "2000000", serviceKey: "cirugia" }),
    );
    expect(insights.estimateCost).not.toHaveBeenCalled();
  });

  const calculated = record({
    status: "calculated",
    calculation: {
      currency: "CRC",
      modality: "in",
      amount: "2000000.00",
      recognizedAmount: "2000000.00",
      advance: null,
      insurerPays: "1732500.00",
      patientPays: "267500.00",
      lines: [],
      share: 87,
    },
  }) as never;

  test("con IA autorizada explica a pedido, con etiqueta de simulado y página", async () => {
    jest.mocked(costs.calculateCost).mockResolvedValue(calculated);
    jest.mocked(costs.explainCost).mockResolvedValue({
      status: "answered",
      mode: "simulated",
      explanation: ["A su cargo quedarían ₡267 500."],
      citations: [{ quote: "10% a cargo", pageNumber: 3, title: "Coaseguro" }],
      disclaimer: "No es una liquidación.",
    });
    await renderAgent("CostAdvisor");
    await submitCost();
    const panel = card("CostAdvisor");
    expect(costs.explainCost).not.toHaveBeenCalled();
    await userEvent.click(
      await within(panel).findByRole("button", {
        name: "Explicar en lenguaje sencillo (IA)",
      }),
    );
    expect(
      await within(panel).findByText("A su cargo quedarían ₡267 500."),
    ).toBeInTheDocument();
    expect(within(panel).getByText("Resultado simulado")).toBeInTheDocument();
    expect(within(panel).getByText(/página 3/)).toBeInTheDocument();
    expect(costs.explainCost).toHaveBeenCalledWith(
      expect.any(String),
      target.policyId,
      "r1",
    );
  });

  test("sin autorización de IA muestra solo el cálculo", async () => {
    consent(false);
    jest.mocked(costs.calculateCost).mockResolvedValue(calculated);
    await renderAgent("CostAdvisor");
    await submitCost();
    const panel = card("CostAdvisor");
    expect(
      await within(panel).findByText(/se muestra solo el cálculo/),
    ).toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: /Explicar/ }),
    ).toBeNull();
  });

  test("una explicación descartada lo dice y no cambia el cálculo", async () => {
    jest.mocked(costs.calculateCost).mockResolvedValue(calculated);
    jest.mocked(costs.explainCost).mockResolvedValue({
      status: "blocked_by_validator",
      mode: "live",
      explanation: [],
      citations: [],
      disclaimer: "x",
    });
    await renderAgent("CostAdvisor");
    await submitCost();
    await userEvent.click(
      await within(card("CostAdvisor")).findByRole("button", {
        name: /Explicar/,
      }),
    );
    expect(
      await screen.findByText(/no superó la verificación/),
    ).toBeInTheDocument();
  });

  test("sin datos suficientes se abstiene y nombra en español lo que falta", async () => {
    jest.mocked(costs.calculateCost).mockResolvedValue(
      record({
        status: "incomplete",
        missing: [
          {
            key: "tariff",
            title: "Tarifa reconocida",
            why: "Su póliza no la indica.",
            state: "not_in_document",
            userCanEnter: null,
          },
        ],
      }) as never,
    );
    await renderAgent("CostAdvisor");
    await submitCost();
    expect(
      await screen.findByText(/Falta: Tarifa reconocida/),
    ).toBeInTheDocument();
  });

  test("si no se puede leer la póliza avisa", async () => {
    jest.mocked(costs.getCostSetup).mockRejectedValue(new Error("synthetic"));
    await renderAgent("CostAdvisor");
    expect(
      await within(card("CostAdvisor")).findByRole("alert"),
    ).toHaveTextContent("No pudimos leer esta póliza.");
  });

  test("si el cálculo falla avisa", async () => {
    jest.mocked(costs.calculateCost).mockRejectedValue(new Error("synthetic"));
    await renderAgent("CostAdvisor");
    await submitCost();
    expect(
      await within(card("CostAdvisor")).findByRole("alert"),
    ).toHaveTextContent("No pudimos calcular la estimación.");
  });
});

describe("trámites y finanzas", () => {
  beforeEach(() => {
    jest
      .mocked(claims.listClaims)
      .mockResolvedValue({ claims: [claim] } as never);
    jest
      .mocked(finance.listExpenses)
      .mockResolvedValue({ expenses: [expense] } as never);
  });
  const pickClaim = async (name: string) => {
    await waitFor(() =>
      expect(
        within(card(name)).getByRole("option", { name: /Reembolso sintético/ }),
      ).toBeInTheDocument(),
    );
    fireEvent.change(within(card(name)).getByLabelText("Trámite propio"), {
      target: { value: claim.id },
    });
  };

  test("DocumentCheck lista lo entregado, lo que falta y lo sin confirmar, sin aprobar el trámite", async () => {
    jest.mocked(insights.refreshClaimInsights).mockResolvedValue({
      documentCheck: view("ready", {
        missingCount: 2,
        items: [
          { label: "Factura", status: "missing", citations: [] },
          { label: "Informe médico", status: "present", citations: [] },
          { label: "Receta", status: "unknown", citations: [] },
        ],
      }),
      guidance: view("not_started", null),
    } as never);
    await renderAgent("DocumentCheck");
    await pickClaim("DocumentCheck");
    await run("DocumentCheck");
    expect(
      await screen.findByText("Faltan 2 documentos o requisitos."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Factura:\s*Falta/)).toBeInTheDocument();
    expect(screen.getByText(/Informe médico:\s*Entregado/)).toBeInTheDocument();
    expect(screen.getByText(/Receta:\s*Sin confirmar/)).toBeInTheDocument();
    expect(insights.refreshClaimInsights).toHaveBeenCalledWith(
      expect.any(String),
      claim.id,
    );
  });

  test("DocumentCheck sin faltantes lo dice", async () => {
    jest.mocked(insights.refreshClaimInsights).mockResolvedValue({
      documentCheck: view("ready", {
        missingCount: 0,
        items: [{ label: "Factura", status: "present", citations: [] }],
      }),
      guidance: view("not_started", null),
    } as never);
    await renderAgent("DocumentCheck");
    await pickClaim("DocumentCheck");
    await run("DocumentCheck");
    expect(
      await screen.findByText(
        "No se identifican faltantes en los requisitos revisados.",
      ),
    ).toBeInTheDocument();
  });

  test("ClaimAssistant muestra los pasos siguientes y, sin requisitos confirmados, el estado y su motivo", async () => {
    jest
      .mocked(insights.refreshClaimInsights)
      .mockResolvedValueOnce({
        documentCheck: view("not_started", null),
        guidance: view("ready", {
          nextSteps: [{ text: "Reúna la factura original" }],
          summary: "Resumen del trámite",
          observations: [{ statement: "Plazo vigente" }],
          disclaimer: "Orientación informativa.",
        }),
      } as never)
      .mockResolvedValueOnce({
        documentCheck: view("not_started", null),
        guidance: view("not_started", null, { reason: "NO_REQUIREMENTS" }),
      } as never);
    await renderAgent("ClaimAssistant");
    await pickClaim("ClaimAssistant");
    await run("ClaimAssistant");
    expect(
      await screen.findByText("Reúna la factura original"),
    ).toBeInTheDocument();
    expect(screen.getByText("Resumen del trámite")).toBeInTheDocument();
    expect(screen.getByText("Plazo vigente")).toBeInTheDocument();
    expect(screen.getByText("Orientación informativa.")).toBeInTheDocument();
    await run("ClaimAssistant");
    expect(
      await screen.findByText(
        /Estado: Aún no iniciado · No hay requisitos confirmados/,
      ),
    ).toBeInTheDocument();
  });

  test("si revisar el trámite falla avisa", async () => {
    jest
      .mocked(insights.refreshClaimInsights)
      .mockRejectedValue(new Error("synthetic"));
    await renderAgent("ClaimAssistant");
    await pickClaim("ClaimAssistant");
    await run("ClaimAssistant");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos revisar el trámite.",
    );
  });

  test("FinancialInsights resume solo datos propios y, sin datos, lo indica", async () => {
    jest
      .mocked(insights.requestFinanceInsights)
      .mockResolvedValueOnce({
        insights: view("ready", { summary: "Gastó ₡120 000 este mes" }),
      } as never)
      .mockResolvedValueOnce({
        insights: view("unavailable", null, {
          reason: "NO_DATA",
          mode: "none",
        }),
      } as never)
      .mockRejectedValueOnce(new Error("synthetic"));
    await renderAgent("FinancialInsights");
    await run("FinancialInsights");
    expect(
      await screen.findByText("Gastó ₡120 000 este mes"),
    ).toBeInTheDocument();
    await run("FinancialInsights");
    expect(
      await screen.findByText(
        /Estado: No disponible · Aún no hay datos registrados/,
      ),
    ).toBeInTheDocument();
    await run("FinancialInsights");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos resumir sus finanzas.",
    );
  });
});

describe("ejecuciones recientes", () => {
  const runRow = (id: string, agent: string, status: string, mode: string) => ({
    id,
    agent,
    status,
    mode,
    model: null,
    promptVersion: "v1",
    createdAt: "2026-12-10T10:00:00.000Z",
  });

  test("lista cada ejecución con su agente, estado y modo", async () => {
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [
        runRow("1", "coverage_ai", "answered", "simulated"),
        runRow("2", "exclusion_ai", "insufficient_info", "none"),
        runRow("3", "seguro_chat", "blocked_by_validator", "live"),
        runRow("4", "otro_agente", "provider_error", "live"),
      ],
    } as never);
    await renderAt("/asegurado/agentes");
    const runs = within(
      await screen.findByRole("region", { name: "Ejecuciones recientes" }),
    );
    expect(
      await runs.findByText(/Consultar coberturas y beneficios/),
    ).toBeInTheDocument();
    expect(runs.getByText(/Exclusiones de mi seguro/)).toBeInTheDocument();
    expect(runs.getByText(/Asistente de seguros/)).toBeInTheDocument();
    expect(runs.getByText(/No se pudo completar/)).toBeInTheDocument();
  });

  test("al terminar, el resultado toma el estado y la fecha registrados en la ejecución", async () => {
    jest.mocked(ai.askCoverage).mockResolvedValue({
      status: "answered",
      mode: "none",
      result: { points: [], notFound: [], needsConfirmation: [] },
      disclaimer: "x",
    } as never);
    jest
      .mocked(ai.listInteractions)
      .mockResolvedValueOnce({ interactions: [] })
      .mockResolvedValue({
        interactions: [
          runRow("9", "coverage_ai", "insufficient_info", "simulated"),
        ],
      } as never);
    await renderAgent("CoverageAI");
    await userEvent.type(
      within(card("CoverageAI")).getByLabelText("Pregunta sobre su póliza"),
      "¿Qué cubre?",
    );
    await run("CoverageAI");
    expect(
      await screen.findByText(
        /Estado: Información insuficiente; se abstuvo.*Resultado simulado/,
      ),
    ).toBeInTheDocument();
  });
});

describe("ejecuciones recientes por agente", () => {
  const row = (id: string, agent: string) => ({
    id,
    agent,
    status: "answered",
    mode: "simulated",
    model: null,
    promptVersion: "v1",
    createdAt: "2026-12-10T10:00:00.000Z",
  });

  test("la página de un agente solo lista las suyas", async () => {
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [row("1", "coverage_ai"), row("2", "exclusion_ai")],
    } as never);
    await renderAgent("ExclusionAI");
    const runs = within(
      screen.getByRole("region", { name: "Ejecuciones recientes" }),
    );
    expect(await runs.findByText(/ExclusionAI/)).toBeInTheDocument();
    expect(runs.queryByText(/CoverageAI/)).toBeNull();
  });

  test("si fallan avisa y permite reintentar", async () => {
    jest.mocked(ai.listInteractions).mockRejectedValueOnce(new Error("x"));
    await renderAt("/asegurado/agentes");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar el estado de las ejecuciones.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText("Aún no hay ejecuciones registradas."),
    ).toBeInTheDocument();
  });
});
