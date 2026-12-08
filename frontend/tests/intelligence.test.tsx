// M03/M04/M05: consentimiento, aviso simulado, análisis, citas, copilot y agentes.
// Los datos son sintéticos y viven solo en las pruebas.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PolicyAnalysisPage from "../src/pages/private/PolicyAnalysisPage";
import CopilotPage from "../src/pages/private/CopilotPage";
import AgentsPage from "../src/pages/private/AgentsPage";
import PrivateLayout from "../src/components/private/PrivateLayout";
import { findQuoteRange } from "../src/components/intelligence/quoteRange";
import ModeNotice from "../src/components/intelligence/ModeNotice";
import * as ai from "../src/services/intelligenceService";
import * as insurance from "../src/services/insuranceService";
import { describeAiError } from "../src/services/aiErrors";
import { ApiError } from "../src/services/api";
import type { ReactNode } from "react";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const SIMULATED = "Modo simulado: no se consultó ningún modelo de IA";
type Operation = (token: string) => Promise<unknown>;
const authorized = jest.fn<Promise<unknown>, [Operation, object?]>();
const POLICY = "policy-1";
const VERSION = "version-1";
const target = { policyId: POLICY, versionId: VERSION };
const quote = "Cobertura: hospitalización por accidente hasta CRC 500000";

const apiError = (status: number, code: string) =>
  new ApiError("http", "texto del servidor", { status, code });

const consent = (granted: boolean): ai.AiConsent => ({
  available: true,
  granted,
  document: { version: "1.0", content: "Texto sintético de autorización." },
  decidedAt: granted ? "2026-12-01T12:00:00.000Z" : null,
});
const clause: ai.Clause = {
  id: "clause-1",
  clauseType: "coverage",
  title: "Hospitalización",
  sectionRef: "Sección 1",
  pageNumber: 2,
  quote,
  amount: 500000,
  currency: "CRC",
  confirmed: false,
};
const requirement: ai.Clause = {
  ...clause,
  id: "clause-req",
  clauseType: "requirement",
  title: "Factura original",
  quote: "Requisito: presentar la factura original",
  amount: null,
  currency: null,
  confirmed: true,
};
const analysis = (overrides: Partial<ai.Analysis> = {}): ai.Analysis => ({
  status: "needs_review",
  attempts: 1,
  errorCode: null,
  confirmed: false,
  policyVersion: { id: VERSION, versionNumber: 1 },
  mode: "simulated",
  summary: [{ statement: "Incluye hospitalización.", pages: [2] }],
  clauses: [clause],
  ...overrides,
});
const citation: ai.Citation = {
  ref: "C1",
  type: "clause",
  id: "clause-1",
  quote,
  title: "Hospitalización",
  pageNumber: 2,
  sectionRef: null,
  sourceUrl: null,
  verifiedAt: null,
};
const answered: ai.ChatReply = {
  status: "answered",
  mode: "simulated",
  route: "coverage_ai",
  disclaimer: "Orientación informativa.",
  result: {
    points: [
      {
        statement: "Su póliza menciona hospitalización.",
        citations: [citation],
      },
      {
        statement: "Dato general sobre hospitalización.",
        citations: [
          {
            ...citation,
            ref: "K1",
            type: "knowledge",
            pageNumber: null,
            sourceUrl: "https://example.test/fuente",
            verifiedAt: "2026-12-01T12:00:00.000Z",
          },
        ],
      },
    ],
    notFound: ["No se menciona cirugía estética."],
    needsConfirmation: ["Confirme el plazo."],
  },
};
const abstained: ai.ChatReply = {
  ...answered,
  status: "insufficient_info",
  mode: "none",
  route: "general",
  result: {
    points: [],
    notFound: ["No se encontró información suficiente."],
    needsConfirmation: ["Confirme con su aseguradora."],
  },
};
const conversation: ai.Conversation = {
  id: "conv-1",
  ...target,
  createdAt: "2026-12-01T12:00:00.000Z",
  updatedAt: "2026-12-01T12:00:00.000Z",
};
const agent = (
  id: string,
  name: string,
  kind: ai.AgentKind = "model",
  available = true,
): ai.Agent => ({ id, name, kind, available });
const agents = [
  agent("policy_reader", "PolicyReader"),
  agent("coverage_ai", "CoverageAI"),
  agent("cost_advisor", "CostAdvisor", "calculation"),
  agent("document_check", "DocumentCheck", "calculation"),
  agent("seguro_chat", "SeguroChat"),
  agent("claim_assistant", "ClaimAssistant", "model", false),
];
const catalog = (mode: ai.AiMode): ai.AgentCatalogReply => ({
  mode,
  provider:
    mode === "live" ? "deepseek" : mode === "simulated" ? "simulator" : null,
  model: mode === "live" ? "deepseek-chat" : null,
  agents,
});
const policy = {
  id: POLICY,
  policyType: "medical" as const,
  policyNumberMasked: "••••1234",
  startDate: null,
  endDate: null,
  renewalDate: null,
  insurerName: null,
  status: "active",
  currentVersion: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const document_ = {
  id: "doc-1",
  classification: "personal_private",
  category: "personal_private",
  filename: "factura.pdf",
  mimeType: "application/pdf",
  sizeBytes: 100,
  sha256: "a".repeat(64),
  status: "ready",
  processingStatus: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const detail = {
  ...policy,
  policyNumber: "SYN-1234",
  insurerOrganizationId: null,
  insuranceProductId: null,
  premiumAmount: null,
  currency: null,
  paymentFrequency: null,
  notes: null,
  versions: [
    {
      id: VERSION,
      versionNumber: 1,
      effectiveFrom: "2026-01-01",
      status: "active",
      document: document_,
    },
  ],
};

beforeEach(() => {
  jest.resetAllMocks();
  authorized.mockImplementation((operation) => operation("token"));
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "Persona Sintética", role: "insured" },
    authorized,
  });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  jest.mocked(insurance.getPolicy).mockResolvedValue({ policy: detail });
  jest
    .mocked(insurance.listDocuments)
    .mockResolvedValue({ documents: [document_] });
  jest.mocked(ai.getAgents).mockResolvedValue(catalog("simulated"));
  jest.mocked(ai.getAiConsent).mockResolvedValue(consent(true));
  jest.mocked(ai.getAnalysis).mockResolvedValue(analysis());
  jest.mocked(ai.listInteractions).mockResolvedValue({ interactions: [] });
  jest.mocked(ai.listMemories).mockResolvedValue({ memories: [] });
  jest
    .mocked(ai.listConversations)
    .mockResolvedValue({ conversations: [conversation] });
  jest.mocked(ai.getConversation).mockResolvedValue({
    conversation: { ...conversation, messages: [] },
  });
});

function renderAt(entry: string, path: string, element: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path={path} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}
const renderAnalysis = (id = POLICY) =>
  renderAt(
    `/asegurado/polizas/${id}/analisis`,
    "/asegurado/polizas/:policyId/analisis",
    <PolicyAnalysisPage />,
  );
const renderCopilot = () =>
  renderAt("/c?policyId=policy-1", "/c", <CopilotPage />);
const renderAgents = () => renderAt("/a", "/a", <AgentsPage />);

describe("consentimiento de IA", () => {
  it("exige una acción explícita, permite revocar y bloquea el análisis sin autorización", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getAiConsent).mockResolvedValue(consent(false));
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
    jest.mocked(ai.setAiConsent).mockResolvedValueOnce(consent(true));
    renderAnalysis();

    expect(
      await screen.findByText("Texto sintético de autorización."),
    ).toBeInTheDocument();
    const analyze = await screen.findByRole("button", {
      name: "Analizar póliza",
    });
    expect(analyze).toBeDisabled();
    const grant = screen.getByRole("button", {
      name: "Autorizar procesamiento con IA",
    });
    expect(grant).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(grant);
    expect(ai.setAiConsent).toHaveBeenCalledWith("token", "granted");
    await waitFor(() => expect(analyze).toBeEnabled());

    jest.mocked(ai.setAiConsent).mockResolvedValueOnce(consent(false));
    await user.click(
      screen.getByRole("button", { name: "Revocar autorización" }),
    );
    expect(ai.setAiConsent).toHaveBeenLastCalledWith("token", "revoked");
    await waitFor(() => expect(analyze).toBeDisabled());
  });

  it("vuelve a consultar la autorización si el servidor la exige", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(analysis({ status: "not_started", clauses: [] }));
    jest
      .mocked(ai.analyzePolicy)
      .mockRejectedValue(apiError(403, "AI_CONSENT_REQUIRED"));
    renderAnalysis();
    const analyze = await screen.findByRole("button", {
      name: "Analizar póliza",
    });
    await waitFor(() => expect(analyze).toBeEnabled());
    jest.mocked(ai.getAiConsent).mockResolvedValue(consent(false));
    await user.click(analyze);
    expect(
      await screen.findByRole("button", {
        name: "Autorizar procesamiento con IA",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Debe autorizar el procesamiento con IA",
    );
  });

  it("informa cuando la autorización no está disponible o no se puede consultar", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.getAiConsent)
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue({
        available: false,
        granted: false,
        document: null,
        decidedAt: null,
      });
    renderAnalysis();
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText(/autorización para usar IA no está disponible/),
    ).toBeInTheDocument();
  });
});

describe("M03 análisis de póliza", () => {
  it("muestra el aviso simulado, analiza, confirma y habilita las consultas", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
    jest.mocked(ai.analyzePolicy).mockResolvedValue(analysis());
    jest.mocked(ai.confirmAnalysis).mockResolvedValue(
      analysis({
        status: "succeeded",
        confirmed: true,
        clauses: [{ ...clause, confirmed: true }],
      }),
    );
    jest
      .mocked(ai.askQuestion)
      .mockResolvedValue({ ...answered, mode: "simulated" });
    renderAnalysis();

    expect(await screen.findByText(SIMULATED)).toBeInTheDocument();
    const analyze = await screen.findByRole("button", {
      name: "Analizar póliza",
    });
    await waitFor(() => expect(analyze).toBeEnabled());
    await user.click(analyze);
    expect(ai.analyzePolicy).toHaveBeenCalledWith("token", target, false);
    expect(authorized).toHaveBeenCalledWith(expect.any(Function), {
      safeToRepeat: false,
    });

    expect(
      await screen.findByRole("heading", { name: "Hospitalización" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin confirmar")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", {
        name: "Consultar cobertura o exclusiones",
      }),
    ).not.toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirmar cláusulas" });
    expect(confirm).toBeDisabled();
    await user.click(
      screen.getByRole("checkbox", { name: /Revisé las cláusulas/ }),
    );
    await user.click(confirm);
    expect(ai.confirmAnalysis).toHaveBeenCalledWith("token", target);

    const question = await screen.findByLabelText("Su pregunta");
    await user.type(question, "ab");
    await user.click(screen.getByRole("button", { name: "Consultar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("de 5 a 500");
    expect(ai.askQuestion).not.toHaveBeenCalled();
    await user.type(question, " hospitalización");
    await user.click(screen.getByRole("button", { name: "Consultar" }));
    expect(ai.askQuestion).toHaveBeenCalledWith("token", "coverage", {
      ...target,
      question: "ab hospitalización",
    });
    expect(
      await screen.findByRole("heading", { name: "Encontrado en su póliza" }),
    ).toBeInTheDocument();
    await user.selectOptions(
      screen.getByLabelText("Tipo de consulta"),
      "exclusions",
    );
    expect(
      screen.queryByRole("heading", { name: "Encontrado en su póliza" }),
    ).not.toBeInTheDocument();
  });

  it("verifica una cita mostrando la página con el fragmento resaltado como texto plano", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getPolicyPage).mockResolvedValue({
      pageNumber: 2,
      pageCount: 3,
      text: `<b>Encabezado</b>\n${quote.replace("por ", "por\n  ")}\nFin`,
    });
    const view = renderAnalysis();
    const verify = await screen.findByRole("button", {
      name: "Verificar en página 2",
    });
    await user.click(verify);
    expect(
      await screen.findByText("Fragmento resaltado en la página 2 de 3."),
    ).toBeInTheDocument();
    expect(ai.getPolicyPage).toHaveBeenCalledWith("token", target, 2);
    expect(view.container.querySelector("mark")?.textContent).toBe(
      quote.replace("por ", "por\n  "),
    );
    expect(view.container.querySelector("b")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ocultar página 2" }));
    expect(view.container.querySelector("mark")).toBeNull();

    jest.mocked(ai.getPolicyPage).mockResolvedValue({
      pageNumber: 2,
      pageCount: 3,
      text: "Otro contenido",
    });
    await user.click(
      screen.getByRole("button", { name: "Verificar en página 2" }),
    );
    expect(
      await screen.findByText(/No pudimos ubicar el fragmento exacto/),
    ).toBeInTheDocument();
  });

  it("explica un análisis fallido y no repite la llamada de IA por sí solo", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "failed",
        errorCode: "DOCUMENT_WITHOUT_TEXT",
        mode: null,
        summary: [],
        clauses: [],
      }),
    );
    jest
      .mocked(ai.analyzePolicy)
      .mockRejectedValue(apiError(504, "AI_TIMEOUT"));
    renderAnalysis();
    expect(
      await screen.findByText(/no tiene texto que se pueda leer/),
    ).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Volver a analizar" });
    await waitFor(() => expect(retry).toBeEnabled());
    await user.click(retry);
    expect(
      await screen.findByText("La IA tardó demasiado en responder."),
    ).toBeInTheDocument();
    expect(ai.analyzePolicy).toHaveBeenCalledTimes(1);
  });

  it("indica la IA deshabilitada y rechaza una póliza ajena", async () => {
    jest.mocked(ai.getAgents).mockResolvedValue(catalog("disabled"));
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
    const view = renderAnalysis();
    expect(
      await screen.findByText(/La IA está deshabilitada en este entorno/),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Analizar póliza" }),
    ).toBeDisabled();
    view.unmount();

    renderAnalysis("policy-ajena");
    expect(
      await screen.findByText("No encontramos esta póliza en su cuenta."),
    ).toBeInTheDocument();
  });
});

describe("M04 Copilot", () => {
  it("responde con citas, se abstiene cuando no hay respaldo y elimina la conversación", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.sendMessage)
      .mockResolvedValueOnce({ reply: answered })
      .mockResolvedValueOnce({ reply: abstained });
    jest.mocked(ai.deleteConversation).mockResolvedValue(undefined);
    renderCopilot();

    await user.click(
      await screen.findByRole("button", { name: /^Médico ••••1234/ }),
    );
    const log = await screen.findByRole("log", { name: "Mensajes" });
    expect(log).toHaveAttribute("aria-live", "polite");
    const input = screen.getByLabelText("Su mensaje");
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, "ab");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("al menos 3");

    await user.type(input, "c ¿cubre hospital?");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(ai.sendMessage).toHaveBeenCalledWith(
      "token",
      "conv-1",
      "abc ¿cubre hospital?",
    );
    expect(
      await within(log).findByText("Su póliza menciona hospitalización."),
    ).toBeInTheDocument();
    for (const name of [
      "Encontrado en su póliza",
      "Información general (no es parte de su póliza)",
      "No encontrado",
      "Confirme con su aseguradora",
    ])
      expect(within(log).getByRole("heading", { name })).toBeInTheDocument();
    expect(
      within(log).getByRole("button", { name: "Verificar en página 2" }),
    ).toBeInTheDocument();
    expect(
      within(log).getByRole("link", { name: /Abrir fuente/ }),
    ).toHaveAttribute("href", "https://example.test/fuente");
    expect(within(log).getByText(SIMULATED)).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.type(input, "¿y los lentes?");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(
      await within(log).findByText(/No hay información suficiente/),
    ).toBeInTheDocument();
    expect(
      within(log).getByText(/no se consultó ningún modelo de IA\.$/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /^Eliminar conversación/ }),
    );
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(
      screen.getByRole("button", { name: /^Eliminar conversación/ }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar eliminación" }),
    );
    expect(ai.deleteConversation).toHaveBeenCalledWith("token", "conv-1");
    expect(
      await screen.findByText("Todavía no tiene conversaciones."),
    ).toBeInTheDocument();
  });

  it("crea una conversación, muestra el historial y conserva el texto ante un error", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.listConversations).mockResolvedValue({ conversations: [] });
    jest.mocked(ai.createConversation).mockResolvedValue({ conversation });
    jest.mocked(ai.getConversation).mockResolvedValue({
      conversation: {
        ...conversation,
        messages: [
          {
            id: "m-1",
            role: "user",
            createdAt: conversation.createdAt,
            text: "Pregunta anterior",
          },
          {
            ...abstained,
            id: "m-2",
            role: "assistant",
            createdAt: conversation.createdAt,
          },
        ],
      },
    });
    jest
      .mocked(ai.sendMessage)
      .mockRejectedValue(apiError(429, "AI_QUOTA_EXCEEDED"));
    renderCopilot();
    const create = await screen.findByRole("button", {
      name: "Nueva conversación",
    });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    expect(ai.createConversation).toHaveBeenCalledWith("token", target);
    expect(await screen.findByText("Pregunta anterior")).toBeInTheDocument();
    const input = screen.getByLabelText("Su mensaje");
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, "Otra pregunta");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(
      await screen.findByText("Alcanzó el límite diario de consultas con IA."),
    ).toBeInTheDocument();
    expect(input).toHaveValue("Otra pregunta");
    await user.click(
      screen.getByRole("button", { name: "Actualizar conversación" }),
    );
    expect(ai.getConversation).toHaveBeenCalledTimes(2);
  });

  it("muestra el estado vacío sin pólizas y el error de carga con reintento", async () => {
    const user = userEvent.setup();
    jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
    jest
      .mocked(ai.listConversations)
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue({ conversations: [] });
    renderCopilot();
    expect(
      await screen.findByText(/Aún no tiene pólizas registradas/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No pudimos cargar sus conversaciones."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText("Todavía no tiene conversaciones."),
    ).toBeInTheDocument();
  });
});

describe("M05 Agentes IA", () => {
  it("muestra catálogo, historial y calcula un costo con su supuesto", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [
        {
          id: "i-1",
          agent: "coverage_ai",
          status: "answered",
          mode: "simulated",
          model: null,
          promptVersion: "v1",
          createdAt: conversation.createdAt,
        },
        {
          id: "i-2",
          agent: "seguro_chat",
          status: "insufficient_info",
          mode: "none",
          model: null,
          promptVersion: "sin-llamada",
          createdAt: conversation.createdAt,
        },
        {
          id: "i-3",
          agent: "claim_assistant",
          status: "answered",
          mode: "live",
          model: "deepseek-chat",
          promptVersion: "v1",
          createdAt: conversation.createdAt,
        },
      ],
    });
    jest.mocked(ai.adviseCost).mockResolvedValue({
      calculation: {
        currency: "CRC",
        amount: "1000.00",
        deductibleApplied: "100.00",
        copayApplied: "90.00",
        excessOverLimit: "0.00",
        estimatedInsurer: "810.00",
        estimatedOutOfPocket: "190.00",
      },
      status: "provider_error",
      mode: "none",
      explanation: [],
      citations: [],
      disclaimer: "Estimación sintética.",
      errorCode: "AI_BUDGET_EXHAUSTED",
      notice: "Se agotó el presupuesto de IA: no hubo explicación.",
    });
    renderAgents();
    expect(
      await screen.findByRole("heading", { name: "ClaimAssistant" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No disponible aún")).toBeInTheDocument();
    expect(screen.getByText(SIMULATED)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir Copilot" })).toHaveAttribute(
      "href",
      "/asegurado/copilot",
    );
    expect(await screen.findByText(/Sin llamada al modelo/)).toBeVisible();

    const submit = await screen.findByRole("button", {
      name: "Calcular estimación",
    });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.type(screen.getByLabelText("Monto del gasto"), "1,000");
    await user.type(
      screen.getByLabelText("Copago porcentual (opcional)"),
      "150",
    );
    await user.click(submit);
    expect(screen.getByText(/Use punto decimal/)).toBeInTheDocument();
    expect(screen.getByText("El porcentaje va de 0 a 100.")).toBeVisible();
    expect(screen.getByText("Este dato es obligatorio.")).toBeVisible();
    expect(ai.adviseCost).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Monto del gasto"));
    await user.type(screen.getByLabelText("Monto del gasto"), "1000");
    await user.type(screen.getByLabelText("Deducible"), "100");
    await user.clear(screen.getByLabelText("Copago porcentual (opcional)"));
    await user.type(
      screen.getByLabelText("Copago porcentual (opcional)"),
      "10",
    );
    await user.click(submit);
    expect(ai.adviseCost).toHaveBeenCalledWith("token", {
      ...target,
      currency: "CRC",
      amount: "1000",
      deductible: "100",
      copayPercent: 10,
      limit: null,
    });
    expect(await screen.findByText("CRC 190.00")).toBeInTheDocument();
    expect(screen.getByText("Supuesto de cálculo:")).toBeInTheDocument();
    expect(
      screen.getByText(/Se agotó el presupuesto de IA: no hubo explicación/),
    ).toHaveTextContent("los calculó SegurIA");
    expect(screen.getByText("Proveedor no disponible")).toBeInTheDocument();
    expect(screen.queryByText("DeepSeek real")).not.toBeInTheDocument();
    expect(screen.getByText(/DeepSeek real \(deepseek-chat\)/)).toBeVisible();
    await waitFor(() => expect(ai.listInteractions).toHaveBeenCalledTimes(2));
  });

  it("revisa documentos faltantes contra los requisitos confirmados", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(analysis({ clauses: [clause, requirement] }));
    const entry = {
      requirementClauseId: requirement.id,
      title: requirement.title,
      pageNumber: 2,
      quote: requirement.quote,
    };
    jest.mocked(ai.checkDocuments).mockResolvedValue({
      status: "answered",
      mode: "simulated",
      provided: [{ ...entry, document: document_ }],
      missing: [],
      notes: [{ statement: "Revise la factura.", citations: [citation] }],
      disclaimer: "Lista orientativa.",
    });
    renderAgents();
    await user.selectOptions(
      await screen.findByLabelText("Factura original"),
      "doc-1",
    );
    await user.selectOptions(
      screen.getByLabelText("Tipo de trámite"),
      "indemnity",
    );
    const submit = screen.getByRole("button", { name: "Revisar documentos" });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    expect(ai.checkDocuments).toHaveBeenCalledWith("token", {
      ...target,
      procedureType: "indemnity",
      items: [{ requirementClauseId: requirement.id, documentId: "doc-1" }],
    });
    expect(
      await screen.findByRole("heading", { name: "Documentos asociados" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ninguno.")).toBeInTheDocument();
    expect(screen.getByText("Revise la factura.")).toBeInTheDocument();
  });

  it("avisa cuando no hay requisitos confirmados e informa errores", async () => {
    const user = userEvent.setup();
    jest
      .mocked(ai.listInteractions)
      .mockRejectedValue(apiError(503, "AI_STORAGE_UNAVAILABLE"));
    jest.mocked(ai.getAgents).mockResolvedValue(catalog("disabled"));
    renderAgents();
    expect(
      await screen.findByText(/no tiene requisitos confirmados/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/No es posible guardar resultados de IA/),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Deshabilitado").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: "Calcular estimación" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(ai.listInteractions).toHaveBeenCalledTimes(2);
  });
});

describe("proveedor y modo efectivo", () => {
  it.each([
    ["live", "DeepSeek real", /La respuesta la redacta DeepSeek real/],
    ["simulated", SIMULATED, /no provienen de un modelo de IA/],
    ["disabled", "Proveedor no disponible", /Proveedor no disponible en este/],
  ] as const)(
    "identifica el modo %s en el aviso y el catálogo",
    async (mode, notice, detail) => {
      jest.mocked(ai.getAgents).mockResolvedValue(catalog(mode));
      renderAgents();
      expect(await screen.findByText(notice)).toBeInTheDocument();
      expect(screen.getAllByText(detail).length).toBeGreaterThan(0);
      expect(screen.getAllByText("Agente híbrido.")).toHaveLength(2);
      expect(screen.getAllByText("Usa modelo de IA.")).toHaveLength(4);
      if (mode !== "live")
        expect(screen.queryByText("DeepSeek real")).not.toBeInTheDocument();
    },
  );

  it.each([renderCopilot, () => renderAnalysis()])(
    "muestra el modelo real y avisa si no se pudo confirmar el proveedor",
    async (renderPage) => {
      jest.mocked(ai.getAgents).mockResolvedValue(catalog("live"));
      const view = renderPage();
      expect(
        await screen.findByText(/Modelo deepseek-chat\./),
      ).toHaveTextContent("verifíquela con las citas");
      view.unmount();

      jest.mocked(ai.getAgents).mockRejectedValue(new Error("sin red"));
      renderPage();
      expect(
        await screen.findByText(/No pudimos confirmar el proveedor/),
      ).toBeInTheDocument();
      expect(screen.queryByText("DeepSeek real")).not.toBeInTheDocument();
    },
  );

  it.each([
    ["live", false, "DeepSeek real"],
    ["live", true, "DeepSeek real"],
    ["simulated", true, SIMULATED],
    ["none", false, "Para esta respuesta no se consultó ningún modelo de IA."],
    [
      "none",
      true,
      "Agente determinista: calculado por SegurIA, sin consultar un modelo de IA.",
    ],
  ] as const)("ModeNotice %s (cálculo: %s)", (mode, calculation, text) => {
    render(<ModeNotice mode={mode} calculation={calculation} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("un fallo del proveedor nunca se presenta como IA real", () => {
    render(<ModeNotice mode="live" status="provider_error" />);
    expect(screen.getByText("Proveedor no disponible")).toBeInTheDocument();
    expect(screen.queryByText("DeepSeek real")).not.toBeInTheDocument();
  });

  it.each([
    [503, "AI_UNAVAILABLE", /Proveedor no disponible/],
    [502, "AI_PROVIDER_ERROR", /Proveedor no disponible/],
    [502, "AI_INVALID_RESPONSE", /no superó la validación/],
    [502, "AI_TRUNCATED", /incompleta/],
    [504, "AI_TIMEOUT", /tardó demasiado/],
    [429, "AI_BUSY", /muchas consultas/],
    [429, "RATE_LIMITED", /Demasiadas solicitudes/],
    [429, "AI_QUOTA_EXCEEDED", /límite diario/],
    [429, "AI_BUDGET_EXHAUSTED", /presupuesto/],
    [422, "AI_INPUT_TOO_LARGE", /supera el límite/],
    [403, "AI_CONSENT_REQUIRED", /Debe autorizar/],
  ])("explica el error %i %s en español", (status, code, expected) => {
    expect(describeAiError(apiError(status, code), "Genérico")).toMatch(
      expected,
    );
  });
});

describe("utilidades y navegación", () => {
  it("ubica citas con la normalización del backend", () => {
    const text = "La hospi-\n talización  está INCLUIDA.";
    const range = findQuoteRange(text, "hospitalización está incluida");
    expect(range && text.slice(...range)).toBe(
      "hospi-\n talización  está INCLUIDA",
    );
    expect(findQuoteRange("Texto", "ausente")).toBeNull();
    expect(findQuoteRange("Texto", "   ")).toBeNull();
  });

  it("traduce errores sin mostrar el texto del servidor", () => {
    expect(describeAiError(apiError(409, "CONVERSATION_FULL"), "x")).toMatch(
      /límite de mensajes/,
    );
    expect(describeAiError(new ApiError("timeout", "t"), "x")).toMatch(
      /podría haberse registrado/,
    );
    expect(describeAiError(apiError(500, "toString"), "Genérico")).toBe(
      "Genérico",
    );
  });

  it.each([
    ["insured", ["Copilot", "Agentes IA", "Conocimiento"]],
    ["insurer_manager", ["Conocimiento"]],
    ["platform_admin", ["Conocimiento"]],
  ])("añade la navegación del rol %s", (role, links) => {
    mockAuthHook.mockReturnValue({
      user: { id: "u-1", fullName: "Persona", role },
      logout: jest.fn(),
    });
    render(
      <MemoryRouter>
        <PrivateLayout />
      </MemoryRouter>,
    );
    for (const name of links)
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });
});

describe("memoria y consentimiento", () => {
  it("vuelve a consultar la memoria al revocar la autorización", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.setAiConsent).mockResolvedValue(consent(false));
    renderAgents();
    await screen.findByText("Los agentes no tienen memoria guardada.");
    expect(ai.listMemories).toHaveBeenCalledTimes(1);
    await user.click(
      await screen.findByText(
        "Procesamiento con IA autorizado (ver o revocar)",
      ),
    );
    await user.click(
      screen.getByRole("button", { name: "Revocar autorización" }),
    );
    await waitFor(() => expect(ai.listMemories).toHaveBeenCalledTimes(2));
  });
});
