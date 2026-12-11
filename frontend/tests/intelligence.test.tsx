// M03/M04/M05: consentimiento, aviso simulado, análisis, citas, Asistente y agentes.
// Los datos son sintéticos y viven solo en las pruebas.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PolicyAnalysisPage from "../src/pages/private/PolicyAnalysisPage";
import CopilotPage from "../src/pages/private/CopilotPage";
import AiPrivacySection from "../src/components/intelligence/AiPrivacySection";
import PrivateLayout from "../src/components/private/PrivateLayout";
import { findQuoteRange } from "../src/components/intelligence/quoteRange";
import * as ai from "../src/services/intelligenceService";
import * as insurance from "../src/services/insuranceService";
import * as insights from "../src/services/insightsService";
import { describeAiError } from "../src/services/aiErrors";
import { ApiError } from "../src/services/api";
import type { ReactNode } from "react";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/insightsService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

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
  title: "Atención hospitalaria",
  sectionRef: "Sección 1",
  pageNumber: 2,
  quote,
  amount: 500000,
  currency: "CRC",
  confirmed: false,
  quoteVerified: true,
};
const analysis = (overrides: Partial<ai.Analysis> = {}): ai.Analysis => ({
  status: "needs_review",
  attempts: 1,
  errorCode: null,
  confirmed: false,
  policyVersion: { id: VERSION, versionNumber: 1 },
  mode: "simulated",
  model: null,
  analyzedAt: "2026-12-01T15:30:00.000Z",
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
  jest.mocked(insights.getPolicyInsights).mockResolvedValue({
    policyVersion: { id: VERSION, versionNumber: 1 },
    analysis: { status: "succeeded", confirmed: true, errorCode: null },
    coverage: {
      kind: "coverage",
      status: "not_started",
      reason: null,
      stale: false,
      generatedAt: null,
      mode: null,
      canRequest: true,
      data: null,
    },
    exclusions: {
      kind: "exclusions",
      status: "not_started",
      reason: null,
      stale: false,
      generatedAt: null,
      mode: null,
      canRequest: true,
      data: null,
    },
  });
  jest.mocked(insights.listCostEstimates).mockResolvedValue({ estimates: [] });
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
const renderPrivacyAi = () => renderAt("/p", "/p", <AiPrivacySection />);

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
  it("analiza, confirma y habilita los análisis de la póliza", async () => {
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
    renderAnalysis();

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
      await screen.findByRole("heading", { name: "Atención hospitalaria" }),
    ).toBeInTheDocument();
    // Una sola franja, un solo botón de confirmar y la cláusula una sola vez.
    const banner = screen.getByRole("region", {
      name: "Falta 1 paso: revise y confirme su análisis",
    });
    expect(banner).toHaveTextContent("no se puede deshacer");
    expect(banner).toHaveTextContent("requerirá una nueva confirmación");
    expect(banner).toHaveTextContent("solo usan lo que usted confirme");
    expect(banner).toHaveTextContent(
      "No significa que el beneficio esté cubierto ni garantizado",
    );
    expect(screen.getAllByText(quote)).toHaveLength(1);
    expect(screen.getByText("Cita verificada · página 2")).toBeInTheDocument();
    expect(screen.queryByText(/Sin confirmar/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No pudimos verificar/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await user.click(
      within(banner).getByRole("button", {
        name: "Ir al detalle para revisar",
      }),
    );
    expect(
      screen.getByRole("heading", {
        name: "Resumen claro de montos y límites",
      }),
    ).toHaveFocus();
    await user.click(
      screen.getByRole("button", { name: "Ir al paso de confirmación" }),
    );
    expect(
      screen.getByRole("heading", {
        name: "Falta 1 paso: revise y confirme su análisis",
      }),
    ).toHaveFocus();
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

    expect(
      await screen.findByRole("heading", { name: "Coberturas y exclusiones" }),
    ).toBeInTheDocument();
    const done = screen.getByRole("heading", { name: "Confirmado por usted" });
    expect(done).toHaveFocus();
    expect(
      screen.getByText("Su análisis quedó confirmado por usted."),
    ).toHaveAttribute("role", "status");
    expect(
      screen.getByRole("region", { name: "Confirmado por usted" }),
    ).toHaveTextContent("requerirá una nueva confirmación");
    expect(
      screen.getByRole("link", { name: "Preguntar a SegurIA Asistente" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirmar cláusulas" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Cláusulas confirmadas/)).not.toBeInTheDocument();
    // Abrir el análisis solo lee lo guardado: no se pidió ningún análisis nuevo.
    expect(insights.getPolicyInsights).toHaveBeenCalledWith(
      "token",
      POLICY,
      VERSION,
    );
    expect(insights.refreshPolicyInsights).not.toHaveBeenCalled();
    expect(insights.estimateCost).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("link", { name: /Agentes IA/ }),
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
      name: /^Verificar en página 2/,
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
    await user.click(screen.getByRole("button", { name: /^Ocultar página 2/ }));
    expect(view.container.querySelector("mark")).toBeNull();

    jest.mocked(ai.getPolicyPage).mockResolvedValue({
      pageNumber: 2,
      pageCount: 3,
      text: "Otro contenido",
    });
    await user.click(
      screen.getByRole("button", { name: /^Verificar en página 2/ }),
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
    const retry = screen.getByRole("button", { name: "Reintentar análisis" });
    await waitFor(() => expect(retry).toBeEnabled());
    await user.click(retry);
    expect(
      await screen.findByText("La IA tardó demasiado en responder."),
    ).toBeInTheDocument();
    expect(ai.analyzePolicy).toHaveBeenCalledTimes(1);
  });

  it("«Consultar estado» solo consulta (sin analizar) y da retroalimentación visible", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "succeeded",
        confirmed: true,
        clauses: [{ ...clause, confirmed: true }],
      }),
    );
    renderAnalysis();
    const check = await screen.findByRole("button", {
      name: "Consultar estado del análisis",
    });
    expect(
      screen.queryByRole("button", { name: "Actualizar estado" }),
    ).not.toBeInTheDocument();
    await user.click(check);
    expect(ai.getAnalysis).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByText(
        /El análisis está actualizado; no hay cambios \(consultado a las \d{1,2}:\d{2}/,
      ),
    ).toBeInTheDocument();

    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "succeeded",
        confirmed: true,
        attempts: 2,
        clauses: [{ ...clause, confirmed: true }],
      }),
    );
    await user.click(check);
    expect(
      await screen.findByText(/Estado actualizado a las \d{1,2}:\d{2}\./),
    ).toBeInTheDocument();
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
    expect(ai.confirmAnalysis).not.toHaveBeenCalled();
  });

  it("separa las acciones según el estado: analizar, reintentar, revisar y volver a analizar con confirmación", async () => {
    const user = userEvent.setup();
    // Pendiente de revisión.
    const view = renderAnalysis();
    expect(
      await screen.findByRole("button", { name: "Confirmar cláusulas" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Analizar póliza" }),
    ).not.toBeInTheDocument();
    view.unmount();

    // Confirmado: el nuevo análisis exige confirmación y reemplaza solo si termina bien.
    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "succeeded",
        confirmed: true,
        clauses: [{ ...clause, confirmed: true }],
      }),
    );
    jest.mocked(ai.analyzePolicy).mockResolvedValue(analysis({ attempts: 2 }));
    renderAnalysis();
    const redo = await screen.findByRole("button", {
      name: "Volver a analizar con IA",
    });
    expect(
      screen.queryByRole("button", { name: "Confirmar cláusulas" }),
    ).not.toBeInTheDocument();
    await user.click(redo);
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(
      await screen.findByRole("button", { name: "Volver a analizar con IA" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Sí, volver a analizar" }),
    );
    expect(ai.analyzePolicy).toHaveBeenCalledWith("token", target, true);
    expect(
      await screen.findByText("Pendiente de su confirmación"),
    ).toBeVisible();
  });

  it("un reanálisis fallido conserva el análisis confirmado y lo explica", async () => {
    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "succeeded",
        confirmed: true,
        errorCode: "AI_TIMEOUT",
        clauses: [{ ...clause, confirmed: true }],
      }),
    );
    renderAnalysis();
    expect(
      await screen.findByText(/La IA tardó demasiado en responder\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Se conserva el resultado anterior/)).toBeVisible();
    expect(
      screen.getByText("Confirmado por usted", { selector: ".ds-badge" }),
    ).toBeVisible();
  });

  it("indica el origen del análisis guardado: simulador, modelo real o sin registro", async () => {
    const view = renderAnalysis();
    expect(await screen.findByTestId("analysis-origin")).toHaveTextContent(
      "simulador de SegurIA; no lo produjo un modelo de IA real",
    );
    expect(screen.getByTestId("analysis-origin").textContent).not.toMatch(
      /\.\./,
    );
    view.unmount();

    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(analysis({ mode: "live", model: "deepseek-chat" }));
    const live = renderAnalysis();
    expect(await screen.findByTestId("analysis-origin")).toHaveTextContent(
      "modelo de IA real (modelo deepseek-chat)",
    );
    live.unmount();

    jest.mocked(ai.getAnalysis).mockResolvedValue(analysis({ mode: null }));
    renderAnalysis();
    expect(await screen.findByTestId("analysis-origin")).toHaveTextContent(
      "No hay registro del origen",
    );
  });

  it("la franja cuenta las citas sin verificar", async () => {
    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        clauses: [
          { ...clause, quoteVerified: false },
          // Copia idéntica: no se cuenta dos veces.
          { ...clause, id: "clause-2" },
        ],
      }),
    );
    renderAnalysis();
    expect(
      await screen.findByText(/Hay 1 cita que no pudimos verificar/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No pudimos verificar esta cita contra el texto/),
    ).toBeInTheDocument();
  });

  it("la casilla vale solo para el análisis mostrado y un fallo al confirmar lo recarga", async () => {
    const user = userEvent.setup();
    const next = analysis({
      analyzedAt: "2026-12-02T10:00:00.000Z",
      clauses: [{ ...clause, id: "clause-9" }],
    });
    renderAnalysis();
    const box = await screen.findByRole("checkbox", {
      name: /Revisé las cláusulas/,
    });
    await user.click(box);
    expect(box).toBeChecked();
    jest.mocked(ai.getAnalysis).mockResolvedValue(next);
    await user.click(
      screen.getByRole("button", { name: "Consultar estado del análisis" }),
    );
    await waitFor(() => expect(box).not.toBeChecked());

    await user.click(box);
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue({ ...next, analyzedAt: "2026-12-03T10:00:00.000Z" });
    jest
      .mocked(ai.confirmAnalysis)
      .mockRejectedValue(apiError(409, "ANALYSIS_CHANGED"));
    const reads = jest.mocked(ai.getAnalysis).mock.calls.length;
    await user.click(
      screen.getByRole("button", { name: "Confirmar cláusulas" }),
    );
    await waitFor(() => expect(box).not.toBeChecked());
    expect(ai.getAnalysis).toHaveBeenCalledTimes(reads + 1);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirmar cláusulas" }),
    ).toBeDisabled();
  });

  it("rechaza una póliza ajena", async () => {
    renderAnalysis("policy-ajena");
    expect(
      await screen.findByText("No encontramos esta póliza en su cuenta."),
    ).toBeInTheDocument();
  });
});

describe("M04 Asistente", () => {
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
    await user.click(screen.getByRole("button", { name: "Enviar consulta" }));
    expect(screen.getByRole("alert")).toHaveTextContent("al menos 3");

    await user.type(input, "c ¿cubre hospital?");
    await user.click(screen.getByRole("button", { name: "Enviar consulta" }));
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
    expect(
      within(log).getByText("Respuesta simulada, sin modelo de IA"),
    ).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.type(input, "¿y los lentes?");
    await user.click(screen.getByRole("button", { name: "Enviar consulta" }));
    expect(
      await within(log).findByText(/No hay información suficiente/),
    ).toBeInTheDocument();
    expect(
      within(log).getByText(
        "Respuesta de SegurIA, sin consultar un modelo de IA",
      ),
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
      name: "Nueva consulta",
    });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    // La conversación se crea con el primer mensaje, no antes.
    expect(ai.createConversation).not.toHaveBeenCalled();
    const draft = screen.getByLabelText("Su mensaje");
    await waitFor(() => expect(draft).toBeEnabled());
    await user.type(draft, "Otra pregunta");
    await user.click(screen.getByRole("button", { name: "Enviar consulta" }));
    expect(ai.createConversation).toHaveBeenCalledWith("token", target);
    expect(await screen.findByText("Pregunta anterior")).toBeInTheDocument();
    expect(
      await screen.findByText("Alcanzó el límite diario de consultas con IA."),
    ).toBeInTheDocument();
    expect(ai.sendMessage).toHaveBeenCalledWith(
      "token",
      "conv-1",
      "Otra pregunta",
    );
    expect(screen.getByLabelText("Su mensaje")).toHaveValue("Otra pregunta");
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

describe("errores de IA", () => {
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
    // Un guion que no une una palabra se conserva; «‹ ›» equivale a «< >».
    expect(
      findQuoteRange("Deducible -\nno aplica", "Deducible - no aplica"),
    ).toEqual([0, 21]);
    expect(findQuoteRange("Monto < 100 > 50", "monto ‹ 100 › 50")).toEqual([
      0, 16,
    ]);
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
    ["insured", ["SeguroChat", "Centro de ayuda", "Mis beneficios"]],
    ["insurer_manager", ["Base de conocimiento"]],
    ["platform_admin", ["Base de conocimiento"]],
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
    expect(
      screen.queryByRole("link", { name: "Agentes IA" }),
    ).not.toBeInTheDocument();
  });
});

describe("memoria y consentimiento", () => {
  it("vuelve a consultar la memoria al revocar la autorización", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.setAiConsent).mockResolvedValue(consent(false));
    renderPrivacyAi();
    await screen.findByText("SegurIA no tiene nada guardado de sus consultas.");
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

test("el Asistente saluda por su nombre y las sugerencias se envían como consultas reales", async () => {
  const user = userEvent.setup();
  jest.mocked(ai.listConversations).mockResolvedValue({ conversations: [] });
  jest.mocked(ai.createConversation).mockResolvedValue({ conversation });
  jest.mocked(ai.getConversation).mockResolvedValue({
    conversation: { ...conversation, messages: [] },
  });
  jest.mocked(ai.sendMessage).mockResolvedValue({ reply: answered });
  renderCopilot();
  expect(
    await screen.findByRole("heading", {
      name: "¡Hola, Persona! ¿En qué podemos ayudarle hoy?",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: "SegurIA Asistente" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Su asistente inteligente en seguros"),
  ).toBeInTheDocument();
  const suggestions = within(
    screen.getByRole("list", { name: "Preguntas sugeridas" }),
  ).getAllByRole("button");
  expect(suggestions.map((button) => button.textContent)).toEqual([
    "¿Qué cubre mi seguro?",
    "¿Cuánto debo pagar de deducible?",
    "¿Qué no cubre mi póliza?",
    "¿Cómo solicito un reembolso?",
  ]);
  await waitFor(() => expect(suggestions[0]).toBeEnabled());
  await user.click(suggestions[0]);
  expect(ai.createConversation).toHaveBeenCalledWith("token", target);
  await waitFor(() =>
    expect(ai.sendMessage).toHaveBeenCalledWith(
      "token",
      "conv-1",
      "¿Qué cubre mi seguro?",
    ),
  );
  expect(ai.sendMessage).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByText("Su póliza menciona hospitalización."),
  ).toBeInTheDocument();
});

test("sin nombre el saludo es genérico", async () => {
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "", role: "insured" },
    authorized,
  });
  renderCopilot();
  expect(
    await screen.findByRole("heading", {
      name: "¡Hola! ¿En qué podemos ayudarle hoy?",
    }),
  ).toBeInTheDocument();
});

test("Enter envía, Mayús+Enter agrega una línea y un saludo local se identifica como tal", async () => {
  const user = userEvent.setup();
  jest.mocked(ai.sendMessage).mockResolvedValue({
    reply: {
      ...abstained,
      status: "answered",
      kind: "social",
      text: "¡Hola! Soy el Asistente SegurIA. ¿En qué puedo ayudarle hoy?",
      result: { points: [], notFound: [], needsConfirmation: [] },
    },
  });
  renderCopilot();
  await user.click(
    await screen.findByRole("button", { name: /^Médico ••••1234/ }),
  );
  const input = await screen.findByLabelText("Su mensaje");
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "Hola{Shift>}{Enter}{/Shift}amigo");
  expect(input).toHaveValue("Hola\namigo");
  expect(ai.sendMessage).not.toHaveBeenCalled();
  await user.clear(input);
  await user.type(input, "Hola{Enter}");
  expect(ai.sendMessage).toHaveBeenCalledWith("token", "conv-1", "Hola");
  const log = screen.getByRole("log", { name: "Mensajes" });
  expect(
    await within(log).findByText(/Soy el Asistente SegurIA/),
  ).toBeInTheDocument();
  expect(
    within(log).getByText("Respuesta local de SegurIA, sin consultar IA"),
  ).toBeInTheDocument();
  expect(within(log).queryByText(/información suficiente/)).toBeNull();
  expect(input).toHaveValue("");
});

test("la respuesta muestra fuentes en chips, formato seguro y detalles técnicos plegados", async () => {
  const user = userEvent.setup();
  jest.mocked(ai.sendMessage).mockResolvedValue({
    reply: {
      ...answered,
      result: {
        ...answered.result,
        points: [
          {
            statement:
              "**Importante** cubre hospital <b>x</b>\n- primero\n- segundo",
            citations: [citation],
          },
        ],
      },
      activity: [
        {
          tool: "buscar_clausulas",
          label: "Buscó en las cláusulas",
          agent: "coverage_ai",
        },
      ],
    },
  });
  renderCopilot();
  await user.click(
    await screen.findByRole("button", { name: /^Médico ••••1234/ }),
  );
  const input = await screen.findByLabelText("Su mensaje");
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "¿Qué cubre?{Enter}");
  const log = screen.getByRole("log", { name: "Mensajes" });
  expect(await within(log).findByText("Importante")).toContainHTML("strong");
  expect(within(log).getByText("Importante").tagName).toBe("STRONG");
  expect(within(log).getByText(/<b>x<\/b>/)).toBeInTheDocument();
  expect(log.querySelector("b")).toBeNull();
  expect(within(log).getAllByRole("listitem").length).toBeGreaterThan(2);
  const chips = within(log).getByRole("list", { name: "Fuentes" });
  expect(chips).toHaveTextContent("Fuente: Hospitalización, p. 2");
  const trace = within(log)
    .getByText("Cómo se obtuvo esta respuesta")
    .closest("details");
  expect(trace).not.toHaveAttribute("open");
  expect(trace).toHaveTextContent("Buscó en las cláusulas");
  expect(trace).toHaveTextContent("Análisis de coberturas");
  // Nada técnico fuera del desplegable.
  expect(within(log).queryByText(/buscar_clausulas/)).toBeNull();
});

test("un cálculo se rotula como calculado por SegurIA", async () => {
  const user = userEvent.setup();
  jest.mocked(ai.sendMessage).mockResolvedValue({
    reply: {
      ...answered,
      mode: "live",
      route: "cost_advisor",
      calculation: {
        currency: "CRC",
        amount: "500000.00",
        deductibleApplied: "100000.00",
        copayApplied: "80000.00",
        excessOverLimit: "0.00",
        estimatedInsurer: "320000.00",
        estimatedOutOfPocket: "180000.00",
      },
    },
  });
  renderCopilot();
  await user.click(
    await screen.findByRole("button", { name: /^Médico ••••1234/ }),
  );
  const input = await screen.findByLabelText("Su mensaje");
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "Estime un gasto{Enter}");
  const log = screen.getByRole("log", { name: "Mensajes" });
  expect(await within(log).findByText("Calculado por SegurIA")).toBeVisible();
  expect(
    within(log).getByText("Explicación generada con IA"),
  ).toBeInTheDocument();
});
