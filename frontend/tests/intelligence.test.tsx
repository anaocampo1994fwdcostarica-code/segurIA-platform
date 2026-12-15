// M03/M04/M05: consentimiento, aviso simulado, análisis, citas, Asistente y agentes.
// Los datos son sintéticos y viven solo en las pruebas.
import { act, render, screen, waitFor, within } from "@testing-library/react";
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
  row: null,
};
const analysis = (overrides: Partial<ai.Analysis> = {}): ai.Analysis => ({
  status: "needs_review",
  attempts: 1,
  attemptsLimit: 3,
  attemptsExhausted: false,
  errorCode: null,
  confirmed: false,
  policyVersion: { id: VERSION, versionNumber: 1 },
  mode: "simulated",
  readerVersion: "policy-reader.simulated.v1",
  readerStale: false,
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
    // Autorizar aquí inicia el análisis; en esta prueba el servidor no lo registra.
    jest
      .mocked(ai.analyzePolicy)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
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
  it("muestra el resumen sin confirmar, con un solo botón y sin casilla", async () => {
    renderAnalysis();
    const notice = await screen.findByRole("region", {
      name: "Estado de su resumen",
    });
    expect(notice).toHaveTextContent(
      "Resumen generado automáticamente; verifíquelo con su póliza.",
    );
    expect(notice).toHaveTextContent("no se puede deshacer");
    expect(notice).toHaveTextContent("pedirá confirmar otra vez");
    expect(notice).toHaveTextContent("Resultado simulado");
    expect(notice).not.toHaveTextContent("sin modelo de IA");
    expect(within(notice).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByText(quote).length).toBeGreaterThan(0);
    for (const name of [
      "Datos de la póliza",
      "Suma máxima y disponible",
      "Beneficios",
      "Exclusiones",
    ])
      expect(screen.getByRole("heading", { level: 2, name })).toBeVisible();
    expect(
      screen.queryByText(
        /Falta 1 paso|Pendiente de su|Sin confirmar|Intentos/i,
      ),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/límite de análisis de este documento/),
    ).not.toBeInTheDocument();
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
    expect(ai.confirmAnalysis).not.toHaveBeenCalled();
  });

  it("analiza, confirma enviando una cláusula mostrada y habilita los análisis", async () => {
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
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
    await user.click(analyze);
    expect(ai.analyzePolicy).toHaveBeenCalledWith("token", target, false);
    expect(authorized).toHaveBeenCalledWith(expect.any(Function), {
      safeToRepeat: false,
    });
    expect(
      await screen.findByRole("heading", { name: "Atención hospitalaria" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Cita verificada · página 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirmar resumen" }));
    expect(ai.confirmAnalysis).toHaveBeenCalledWith(
      "token",
      target,
      "clause-1",
    );
    expect(
      await screen.findByRole("heading", { name: "Coberturas y exclusiones" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Confirmado por usted" }),
    ).toHaveFocus();
    expect(
      screen.getByText("Su resumen quedó confirmado por usted."),
    ).toHaveAttribute("role", "status");
    expect(
      screen.getByRole("link", { name: "Preguntar a SegurIA Asistente" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirmar resumen" }),
    ).not.toBeInTheDocument();
    // Abrir el análisis solo lee lo guardado: no se pidió ningún análisis nuevo.
    expect(
      screen.getAllByText(
        "Lectura automática del documento, sin modelo de IA.",
      ),
    ).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Agentes IA" }),
    ).not.toBeInTheDocument();
  });

  it("al autorizar con el análisis sin iniciar, lo inicia con ese clic", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getAiConsent).mockResolvedValue(consent(false));
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
    jest.mocked(ai.setAiConsent).mockResolvedValue(consent(true));
    jest.mocked(ai.analyzePolicy).mockResolvedValue(analysis());
    renderAnalysis();
    await user.click(await screen.findByRole("checkbox"));
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Autorizar procesamiento con IA" }),
    );
    expect(await screen.findByText(quote)).toBeInTheDocument();
    expect(ai.analyzePolicy).toHaveBeenCalledTimes(1);
    expect(ai.analyzePolicy).toHaveBeenCalledWith("token", target, false);
  });

  it("con autorización previa, cargar la pantalla no inicia ningún análisis", async () => {
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ status: "not_started", mode: null, clauses: [] }),
      );
    renderAnalysis();
    const analyze = await screen.findByRole("button", {
      name: "Analizar póliza",
    });
    await waitFor(() => expect(analyze).toBeEnabled());
    expect(ai.analyzePolicy).not.toHaveBeenCalled();
  });

  it("explica el máximo de intentos y conserva el resumen existente", async () => {
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(analysis({ attempts: 3, attemptsExhausted: true }));
    const view = renderAnalysis();
    expect(
      await screen.findByRole("button", { name: /Actualizar/ }),
    ).toBeEnabled();
    expect(
      await screen.findByText(
        /máximo de 3 intentos de análisis automático.*no omite secciones.*impide nuevos intentos con IA/s,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Volver a analizar con IA" }),
    ).not.toBeInTheDocument();
    expect(view.container).toHaveTextContent(
      /Actualizar análisis.*vuelve a leer el PDF sin modelo/,
    );
    view.unmount();

    jest.mocked(ai.getAnalysis).mockResolvedValue(
      analysis({
        status: "failed",
        attempts: 3,
        attemptsExhausted: true,
        errorCode: "DOCUMENT_WITHOUT_TEXT",
        clauses: [],
        summary: [],
      }),
    );
    const failed = renderAnalysis();
    expect(
      await screen.findByRole("button", { name: /Actualizar/ }),
    ).toBeEnabled();
    expect(
      await screen.findByText(/cargar una nueva versión/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reintentar análisis" }),
    ).not.toBeInTheDocument();
    expect(failed.container).toHaveTextContent(/máximo de 3 intentos/);
  });

  describe("mientras está en proceso", () => {
    let hidden = false;
    beforeEach(() => {
      hidden = false;
      jest.useFakeTimers();
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => hidden,
      });
    });
    afterEach(() => {
      jest.useRealTimers();
      Reflect.deleteProperty(document, "hidden");
    });
    const wait = async (times = 1) => {
      for (let i = 0; i < times; i += 1)
        await act(() => jest.advanceTimersByTimeAsync(4_000));
    };
    const reads = () => jest.mocked(ai.getAnalysis).mock.calls.length;
    const processing = () =>
      analysis({ status: "processing", confirmed: true });

    it("consulta con GET cada 4 s, se pausa oculta y no borra lo mostrado", async () => {
      jest.mocked(ai.getAnalysis).mockResolvedValue(processing());
      renderAnalysis();
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(screen.getByText("Analizando su póliza…")).toBeInTheDocument();
      expect(screen.getAllByText(quote).length).toBeGreaterThan(0);
      expect(
        screen.queryByRole("button", { name: "Confirmar resumen" }),
      ).not.toBeInTheDocument();
      expect(reads()).toBe(1);
      await wait();
      expect(reads()).toBe(2);

      hidden = true;
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
      await wait(3);
      expect(reads()).toBe(2);
      hidden = false;
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
      jest.mocked(ai.getAnalysis).mockRejectedValueOnce(new Error("sin red"));
      await wait();
      expect(reads()).toBe(3);
      expect(screen.getAllByText(quote).length).toBeGreaterThan(0);

      jest.mocked(ai.getAnalysis).mockResolvedValue(analysis());
      await wait();
      expect(
        screen.queryByText("Analizando su póliza…"),
      ).not.toBeInTheDocument();
      await wait(3);
      expect(reads()).toBe(4);
      expect(ai.analyzePolicy).not.toHaveBeenCalled();
    });

    it("deja de consultar a las 30 veces y lo dice", async () => {
      jest.mocked(ai.getAnalysis).mockResolvedValue(processing());
      renderAnalysis();
      await act(() => jest.advanceTimersByTimeAsync(0));
      await wait(34);
      expect(reads()).toBe(31);
      expect(
        screen.getByText(/tardando más de lo habitual/),
      ).toBeInTheDocument();
    });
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
        /No hay cambios \(consultado a las \d{1,2}:\d{2}/,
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
    // Resumen disponible sin confirmar.
    const view = renderAnalysis();
    expect(
      await screen.findByRole("button", { name: "Confirmar resumen" }),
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
      screen.queryByRole("button", { name: "Confirmar resumen" }),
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
    expect(await screen.findByText("Resumen disponible")).toBeInTheDocument();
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
    ).toBeInTheDocument();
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

  it("el aviso cuenta las citas sin verificar y dice que se confirman", async () => {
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
    expect(
      screen.getByRole("region", { name: "Estado de su resumen" }),
    ).toHaveTextContent("también quedará confirmada");
  });

  it("si el análisis cambió, lo explica, recarga y confirma lo que ahora se ve", async () => {
    const user = userEvent.setup();
    renderAnalysis();
    const confirm = await screen.findByRole("button", {
      name: "Confirmar resumen",
    });
    jest
      .mocked(ai.getAnalysis)
      .mockResolvedValue(
        analysis({ clauses: [{ ...clause, id: "clause-9" }] }),
      );
    jest
      .mocked(ai.confirmAnalysis)
      .mockRejectedValue(apiError(409, "ANALYSIS_CHANGED"));
    await user.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El análisis cambió mientras lo veía.",
    );
    expect(ai.getAnalysis).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Confirmar resumen" }));
    expect(ai.confirmAnalysis).toHaveBeenLastCalledWith(
      "token",
      target,
      "clause-9",
    );
  });

  it("rechaza una póliza ajena", async () => {
    renderAnalysis("policy-ajena");
    expect(
      await screen.findByText("No encontramos esta póliza en su cuenta."),
    ).toBeInTheDocument();
  });
});

describe("M04 Asistente", () => {
  it("solicita consentimiento solo al consultar, permite cancelar y continúa al autorizar", async () => {
    const user = userEvent.setup();
    jest.mocked(ai.getAiConsent).mockResolvedValue(consent(false));
    jest.mocked(ai.setAiConsent).mockResolvedValue(consent(true));
    jest.mocked(ai.listConversations).mockResolvedValue({ conversations: [] });
    jest.mocked(ai.createConversation).mockResolvedValue({ conversation });
    jest.mocked(ai.sendMessage).mockResolvedValue({ reply: answered });
    renderCopilot();
    const card = await screen.findByRole("button", { name: /Mis coberturas/ });
    await waitFor(() => expect(card).toBeEnabled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ai.sendMessage).not.toHaveBeenCalled();
    await user.click(card);
    expect(
      screen.getByRole("dialog", {
        name: "Autorización para utilizar inteligencia artificial",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Consultar política de privacidad/ }),
    ).toHaveAttribute("href", "/asegurado/privacidad#inteligencia-artificial");
    expect(
      screen.getByRole("button", { name: "Autorizar y continuar" }),
    ).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(ai.setAiConsent).not.toHaveBeenCalled();
    expect(ai.createConversation).not.toHaveBeenCalled();
    expect(ai.sendMessage).not.toHaveBeenCalled();
    await user.click(card);
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: "Autorizar y continuar" }),
    );
    await waitFor(() =>
      expect(ai.setAiConsent).toHaveBeenCalledWith("token", "granted"),
    );
    await waitFor(() =>
      expect(ai.createConversation).toHaveBeenCalledWith("token", target),
    );
    await waitFor(() =>
      expect(ai.sendMessage).toHaveBeenCalledWith(
        "token",
        "conv-1",
        "¿Qué coberturas tiene mi póliza?",
      ),
    );
    expect(
      await screen.findByRole("link", {
        name: "Procesamiento con IA autorizado",
      }),
    ).toHaveAttribute("href", "/asegurado/privacidad#inteligencia-artificial");
  });
  it("pide elegir entre pólizas y distingue archivos con el mismo nombre", async () => {
    const first = {
      ...policy,
      insurerName: "Altura",
      currentVersion: { ...detail.versions[0], status: "superseded" },
    };
    const second = {
      ...first,
      id: "policy-2",
      insurerName: "Brisanova",
      policyNumberMasked: "••••5678",
      currentVersion: detail.versions[0],
    };
    jest
      .mocked(insurance.listPolicies)
      .mockResolvedValue({ policies: [first, second] });
    jest.mocked(ai.listConversations).mockResolvedValue({ conversations: [] });
    renderAt("/c", "/c", <CopilotPage />);
    const choice = await screen.findByLabelText("Póliza para esta consulta");
    expect(screen.getByLabelText("Su mensaje")).toBeDisabled();
    expect(
      within(choice).getByRole("option", { name: /Altura.*1234.*factura.pdf/ }),
    ).toBeInTheDocument();
    expect(
      within(choice).getByRole("option", {
        name: /Brisanova.*5678.*factura.pdf/,
      }),
    ).toBeInTheDocument();
    expect(within(choice).getAllByRole("option")[1]).toHaveTextContent(
      "Brisanova",
    );
    expect(ai.sendMessage).not.toHaveBeenCalled();
  });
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
      within(log).getByText("Respuesta basada en su póliza guardada"),
    ).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.type(input, "¿y los lentes?");
    await user.click(screen.getByRole("button", { name: "Enviar consulta" }));
    expect(
      await within(log).findByText(/No hay información suficiente/),
    ).toBeInTheDocument();
    expect(
      within(log).getAllByText("Respuesta basada en su póliza guardada"),
    ).toHaveLength(2);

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
    ["insured", ["Centro de ayuda", "Mis beneficios"]],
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
    // ADR 0038: el catálogo M05 es solo del asegurado.
    const catalog = screen.queryByRole("link", { name: /Asistentes de IA/ });
    const chat = screen.queryByRole("button", { name: "Abrir SeguroChat" });
    if (role === "insured") {
      expect(catalog).toBeInTheDocument();
      expect(chat).toBeInTheDocument();
    } else {
      expect(catalog).not.toBeInTheDocument();
      expect(chat).not.toBeInTheDocument();
    }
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
  expect(ai.sendMessage).not.toHaveBeenCalled();
  expect(
    await screen.findByRole("heading", {
      name: "¡Hola, Persona!",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { level: 1, name: "Asistente de seguros" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Tu guía inteligente en seguros"),
  ).toBeInTheDocument();
  const suggestions = within(
    screen.getByRole("list", { name: "Preguntas sugeridas" }),
  ).getAllByRole("button");
  expect(suggestions.map((button) => button.textContent)).toEqual([
    "Mis coberturasConozca qué servicios cubre su seguro, porcentajes, límites y condiciones.",
    "Exclusiones de mi seguroDescubra qué situaciones, tratamientos o servicios no están cubiertos.",
    "Orientación sobre reembolsosConozca los pasos y requisitos para realizar un reembolso.",
    "Requisitos y documentosConsulte qué documentos necesita presentar para cada trámite.",
  ]);
  await waitFor(() => expect(suggestions[0]).toBeEnabled());
  await user.click(suggestions[0]);
  expect(ai.createConversation).toHaveBeenCalledWith("token", target);
  await waitFor(() =>
    expect(ai.sendMessage).toHaveBeenCalledWith(
      "token",
      "conv-1",
      "¿Qué coberturas tiene mi póliza?",
    ),
  );
  expect(ai.sendMessage).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByText("Su póliza menciona hospitalización."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("list", { name: "Preguntas sugeridas" }),
  ).not.toBeInTheDocument();
});

test("sin nombre el saludo es genérico", async () => {
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "", role: "insured" },
    authorized,
  });
  renderCopilot();
  expect(
    await screen.findByRole("heading", {
      name: "¡Hola!",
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

test("una respuesta determinista muestra el texto primero y agrupa los puntos por respaldo", async () => {
  const user = userEvent.setup();
  const point = (
    statement: string,
    basis: ai.PointBasis,
    citations: ai.Citation[] = [],
  ) => ({ statement, basis, citations });
  jest.mocked(ai.sendMessage).mockResolvedValue({
    reply: {
      ...answered,
      mode: "none",
      route: "financial_insights",
      module: { label: "Gastos y reembolsos", path: "/asegurado/finanzas" },
      text: "Este es el resumen de sus gastos.",
      result: {
        points: [
          point("Gasto registrado.", "personal"),
          point("Hospitalización confirmada.", "contract_confirmed", [
            citation,
          ]),
          point("Cobertura leída del PDF.", "contract_pending", [citation]),
          point("Paso de la institución.", "institutional"),
          point("Reembolso aproximado.", "estimate"),
        ],
        notFound: [],
        needsConfirmation: [answered.disclaimer],
      },
    },
  });
  renderCopilot();
  await user.click(
    await screen.findByRole("button", { name: /^Médico ••••1234/ }),
  );
  const input = await screen.findByLabelText("Su mensaje");
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, "Mis gastos{Enter}");
  const log = screen.getByRole("log", { name: "Mensajes" });
  const lead = await within(log).findByText(
    "Este es el resumen de sus gastos.",
  );
  const headings = within(log).getAllByRole("heading", { level: 3 });
  expect(headings.map((heading) => heading.textContent)).toEqual([
    "Confirmado en su póliza",
    "Identificado en su PDF, pendiente de confirmar",
    "Información de la institución",
    "Sus registros",
    "Estimación",
  ]);
  expect(
    lead.compareDocumentPosition(headings[0] as Node) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    within(log).getByText("Respuesta basada en su póliza guardada"),
  ).toBeInTheDocument();
  // El aviso repetido por el servidor se muestra una sola vez.
  expect(within(log).getAllByText(answered.disclaimer)).toHaveLength(1);
  expect(within(log).queryByText(/información suficiente/)).toBeNull();
  expect(
    within(log).getByRole("link", { name: "Ir a Gastos y reembolsos" }),
  ).toHaveAttribute("href", "/asegurado/finanzas");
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
