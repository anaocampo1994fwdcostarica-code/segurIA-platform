// Páginas de Reembolsos y Finanzas. Datos sintéticos; los servicios están simulados.
// Abrir, filtrar o registrar nunca pide un análisis: solo lo hace el botón explícito.
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import FinancePage from "../src/pages/private/FinancePage";
import { ApiError } from "../src/services/api";
import * as claims from "../src/services/claimsService";
import * as catalogs from "../src/services/catalogService";
import * as finance from "../src/services/financeService";
import * as insurance from "../src/services/insuranceService";
import * as insights from "../src/services/insightsService";
import type {
  DocumentCheckData,
  FinancialData,
  GuidanceData,
  InsightView,
} from "../src/types/insights";

const mockAuthorized = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => ({ authorized: mockAuthorized }),
}));
jest.mock("../src/auth/sessionCoordinator", () => ({
  StaleSessionError: class StaleSessionError extends Error {},
}));
jest.mock("../src/services/apiErrors", () => ({
  describeApiError: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/claimsService");
jest.mock("../src/services/catalogService");
jest.mock("../src/services/financeService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/insightsService");

const policy = {
  id: "policy-synthetic",
  policyType: "medical",
  policyNumberMasked: "••••1234",
  status: "active",
  currentVersion: null,
} as unknown as insurance.PolicySummary;
const claim: claims.ClaimTracking = {
  id: "claim-synthetic",
  policyId: policy.id,
  policyType: "medical",
  claimType: "reimbursement",
  title: "Reembolso sintético",
  description: null,
  status: "draft",
  eventDate: "2026-12-01",
  submittedAt: null,
  nextDeadline: null,
  deadlineDays: null,
  deadlineStatus: "none",
  amountRequested: "20.00",
  amountApproved: null,
  amountReceived: "0.00",
  currency: "CRC",
  externalReference: null,
  requirements: [],
  documents: [],
  receipts: [],
  history: [],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};
const citation = {
  ref: "C1",
  type: "clause" as const,
  id: "clause-1",
  quote: "Presentar factura",
  title: "Factura",
  pageNumber: 3,
  sectionRef: null,
  sourceUrl: null,
  verifiedAt: null,
};

const view = <T,>(
  kind: InsightView["kind"],
  overrides: Partial<InsightView<T>> = {},
): InsightView<T> => ({
  kind,
  status: "ready",
  reason: null,
  stale: false,
  generatedAt: "2026-12-05T15:00:00.000Z",
  mode: "simulated",
  canRequest: true,
  data: null,
  ...overrides,
});
const notStarted = <T,>(kind: InsightView["kind"]) =>
  view<T>(kind, { status: "not_started", mode: null, generatedAt: null });

const claimInsights = (
  overrides: Partial<insights.ClaimInsights> = {},
): insights.ClaimInsights => ({
  documentCheck: notStarted<DocumentCheckData>("document_check"),
  guidance: notStarted<GuidanceData>("claim_guidance"),
  contacts: [],
  ...overrides,
});
const financeReply = (
  insight: InsightView<FinancialData> = notStarted("financial"),
): insights.FinanceInsights => ({ filters: {}, insights: insight });
const financialData = (
  overrides: Partial<FinancialData> = {},
): FinancialData => ({
  summary: "",
  observations: [],
  disclaimer: "No es asesoría financiera.",
  ...overrides,
});

const emptyExpedient = {
  insurer: { name: null, verification: "not_verified" as const },
  documents: [],
  versions: [],
};
const emptySummary: finance.FinanceSummary = {
  from: null,
  to: null,
  policyId: null,
  currencies: [],
  monthly: [],
  methodology: "Los registros se mantienen separados por moneda.",
};
const colones = {
  currency: "CRC" as const,
  expenses: "120.00",
  premiums: "100.00",
  deductible: "0.00",
  copay: "20.00",
  outOfPocket: "0.00",
  other: "0.00",
  reimbursementsReceived: "25.00",
  totalOutflow: "120.00",
};

/** Valor mostrado junto a un término de las tarjetas de totales. */
const total = (term: string, scope: HTMLElement = document.body) =>
  within(scope).getByText(term, { selector: "dt" }).nextElementSibling;
const card = (heading: string) =>
  within(screen.getByRole("heading", { name: heading }).closest("section")!);
const cardOf = (heading: string) =>
  within(screen.getByRole("heading", { name: heading }).parentElement!);
const change = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

// InsightPanel enlaza con el Centro de Privacidad: las páginas necesitan un router.
const renderClaims = () =>
  render(
    <MemoryRouter>
      <ClaimsPage />
    </MemoryRouter>,
  );
const renderFinance = () =>
  render(
    <MemoryRouter>
      <FinancePage />
    </MemoryRouter>,
  );
async function openClaim() {
  const title = await screen.findByText("Reembolso sintético");
  fireEvent.click(title.closest("summary")!);
}
function chooseSyntheticPdf() {
  const file = new File(["%PDF-1.7 synthetic"], "factura.pdf", {
    type: "application/pdf",
  });
  fireEvent.change(screen.getByLabelText("Agregar archivos al expediente"), {
    target: { files: [file] },
  });
  return file;
}

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthorized.mockImplementation((action: (token: string) => unknown) =>
    action("synthetic-token"),
  );
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [claim] });
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [policy] });
  jest
    .mocked(claims.listClaimExpedient)
    .mockResolvedValue({ expedient: emptyExpedient });
  jest
    .mocked(claims.uploadClaimExpedientFiles)
    .mockResolvedValue({ expedient: emptyExpedient });
  jest.mocked(catalogs.listCatalog).mockResolvedValue({
    items: [
      { id: "type-other", code: "other", label: "Otro documento" } as never,
    ],
  });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  jest
    .mocked(finance.getFinanceSummary)
    .mockResolvedValue({ summary: emptySummary });
  jest.mocked(finance.listExpenses).mockResolvedValue({ expenses: [] });
  jest.mocked(insights.getClaimInsights).mockResolvedValue(claimInsights());
  jest.mocked(insights.getFinanceInsights).mockResolvedValue(financeReply());
});

test("asocia un archivo al requisito sin ejecutar IA al abrir el trámite", async () => {
  const withEvidence: claims.ClaimTracking = {
    ...claim,
    requirements: [
      {
        id: "requirement-1",
        sourceClauseId: "clause-1",
        title: "Factura",
        description: "Factura sintética",
        fulfilled: false,
        fulfilledAt: null,
      },
    ],
    documents: [
      {
        id: "document-1",
        category: "personal_private",
        filename: "factura.pdf",
        sizeBytes: 100,
        sha256: "synthetic",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ],
    requirementEvidence: [],
  };
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [withEvidence] });
  jest
    .mocked(claims.linkRequirementDocument)
    .mockReturnValue(jest.fn().mockResolvedValue({ claim: withEvidence }));
  renderClaims();
  await openClaim();
  expect(insights.refreshClaimInsights).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Asociar documento del expediente"), {
    target: { value: "document-1" },
  });
  await waitFor(() =>
    expect(claims.linkRequirementDocument).toHaveBeenCalledWith(
      "claim-synthetic",
      "requirement-1",
      "document-1",
    ),
  );
});

test("sube un PDF sintético al expediente sin solicitar IA", async () => {
  renderClaims();
  await openClaim();
  // La categoría por defecto se asigna al elegir el archivo: el catálogo ya debe haber cargado.
  await waitFor(() =>
    expect(screen.queryByText(/Cargando documentos del trámite/)).toBeNull(),
  );
  const file = chooseSyntheticPdf();
  expect(await screen.findByText(/factura.pdf/)).toBeInTheDocument();
  // Seleccionar no guarda nada: el original se envía solo al confirmarlo.
  expect(claims.uploadClaimExpedientFiles).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Categoría")).toHaveValue("type-other");
  fireEvent.click(screen.getByRole("button", { name: "Guardar originales" }));
  expect(
    await screen.findByText("Los originales se guardaron en el expediente."),
  ).toBeInTheDocument();
  expect(claims.uploadClaimExpedientFiles).toHaveBeenCalledWith(
    claim.id,
    [file],
    ["type-other"],
    "synthetic-token",
  );
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });
  expect(insights.refreshClaimInsights).not.toHaveBeenCalled();
});

test("al abrir un reembolso, solo lee los resultados de análisis ya guardados", async () => {
  renderClaims();
  await openClaim();
  await waitFor(() =>
    expect(insights.getClaimInsights).toHaveBeenCalledWith(
      "synthetic-token",
      claim.id,
    ),
  );
  expect(insights.refreshClaimInsights).not.toHaveBeenCalled();
});

test("muestra plazo, requisitos y análisis con su origen, y filtra los trámites", async () => {
  jest.mocked(claims.listClaims).mockResolvedValue({
    claims: [
      {
        ...claim,
        status: "partially_approved",
        deadlineStatus: "upcoming",
        amountApproved: "15.00",
        requirements: [
          {
            id: "requirement-1",
            sourceClauseId: "clause-1",
            title: "Factura",
            description: "Adjunte la factura sintética",
            fulfilled: false,
            fulfilledAt: null,
          },
        ],
      },
    ],
  });
  const analysis = claimInsights({
    documentCheck: view<DocumentCheckData>("document_check", {
      mode: "none",
      data: {
        items: [
          {
            requirementId: "clause-1",
            label: "Factura pendiente",
            status: "missing",
            citations: [citation],
          },
        ],
        missingCount: 1,
        disclaimer: "Lista orientativa.",
      },
    }),
    guidance: view<GuidanceData>("claim_guidance", {
      data: {
        points: [
          { statement: "Reúna la factura sintética.", citations: [citation] },
        ],
        nextSteps: [],
        needsConfirmation: ["Sin plazo indicado."],
        disclaimer: "Orientación sobre el reclamo.",
      },
    }),
  });
  jest.mocked(insights.getClaimInsights).mockResolvedValue(analysis);
  jest.mocked(insights.refreshClaimInsights).mockResolvedValue(analysis);
  const page = renderClaims();

  expect(await screen.findByText("Próximo plazo")).toBeInTheDocument();
  await openClaim();
  expect(screen.getByText("Requisitos de la póliza")).toBeInTheDocument();
  const missing = await screen.findByRole("list", {
    name: "Requisitos documentales",
  });
  expect(missing).toHaveTextContent("Factura pendiente · Falta");
  expect(missing).toHaveTextContent("Página 3");
  expect(screen.getByText("Le falta 1 requisito.")).toBeInTheDocument();
  expect(screen.getByText("Reúna la factura sintética.")).toBeInTheDocument();
  expect(screen.getByText("Sin plazo indicado.")).toBeInTheDocument();
  expect(
    screen.getByText(/sin consultar un modelo de inteligencia artificial/),
  ).toBeInTheDocument();
  expect(screen.getByText("Simulado")).toBeInTheDocument();
  expect(screen.getByText(/^Resultado simulado/)).toBeInTheDocument();
  expect(page.container.querySelector("pre")).toBeNull();
  expect(insights.refreshClaimInsights).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Actualizar análisis" }),
    );
  });
  await waitFor(() =>
    expect(insights.refreshClaimInsights).toHaveBeenCalledWith(
      "synthetic-token",
      claim.id,
    ),
  );
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });

  const list = () => cardOf("Mis trámites");
  change(list().getByLabelText("Estado"), "approved");
  change(list().getByLabelText("Buscar"), "sintético");
  change(list().getByLabelText("Tipo"), "indemnity");
  change(list().getByLabelText("Desde"), "01122026");
  change(list().getByLabelText("Hasta"), "09122026");
  await waitFor(() =>
    expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
      q: "sintético",
      status: "approved",
      claimType: "indemnity",
      from: "2026-12-01",
      to: "2026-12-09",
    }),
  );
  expect(insights.refreshClaimInsights).toHaveBeenCalledTimes(1);
});

test("avisa cuando no hay pólizas propias y registra el seguimiento una vez que existe una", async () => {
  jest.mocked(claims.listOwnPolicies).mockResolvedValueOnce({ policies: [] });
  const create = jest.fn().mockResolvedValue({ claim });
  jest.mocked(claims.createClaim).mockReturnValue(create);
  const first = renderClaims();
  expect(
    await screen.findByText(
      "Primero agregue una póliza para asociar su seguimiento.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Guardar seguimiento" }),
  ).toBeNull();
  // Al volver a la pantalla con una póliza ya registrada, aparece el formulario.
  first.unmount();
  renderClaims();
  await screen.findByRole("button", { name: "Guardar seguimiento" });
  const form = cardOf("Nuevo seguimiento");
  change(form.getByLabelText("Póliza"), policy.id);
  change(form.getByLabelText("Título"), "Caso sintético");
  change(form.getByLabelText("Fecha del evento"), "01122026");
  change(form.getByLabelText("Monto solicitado"), "20.00");
  await screen.findByText("Reembolso sintético");
  const reads = jest.mocked(claims.listClaims).mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Guardar seguimiento" }));
  await waitFor(() =>
    expect(claims.listClaims).toHaveBeenCalledTimes(reads + 1),
  );
  expect(claims.createClaim).toHaveBeenCalledWith({
    policyId: policy.id,
    claimType: "reimbursement",
    title: "Caso sintético",
    description: "",
    eventDate: "2026-12-01",
    amountRequested: "20.00",
    currency: "CRC",
    externalReference: "",
  });
  expect(create).toHaveBeenCalledWith("synthetic-token");
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });
  expect(insights.refreshClaimInsights).not.toHaveBeenCalled();
});

test.each([true, false])(
  "las citas del análisis se pueden verificar solo con una versión vigente (%s)",
  async (hasActiveVersion) => {
    jest.mocked(claims.listOwnPolicies).mockResolvedValue({
      policies: [
        {
          ...policy,
          currentVersion: hasActiveVersion
            ? ({ id: "version-1", versionNumber: 1, status: "active" } as never)
            : null,
        },
      ],
    });
    jest.mocked(insights.getClaimInsights).mockResolvedValue(
      claimInsights({
        documentCheck: view<DocumentCheckData>("document_check", {
          status: "waiting_user",
          reason: "NO_REQUIREMENTS",
          mode: null,
          generatedAt: null,
          canRequest: false,
        }),
        guidance: view<GuidanceData>("claim_guidance", {
          data: {
            points: [
              {
                statement: "Reúna la factura sintética.",
                citations: [citation],
              },
            ],
            nextSteps: [],
            needsConfirmation: [],
            disclaimer: "Orientación sobre el reclamo.",
          },
        }),
      }),
    );
    renderClaims();
    await openClaim();
    expect(
      await screen.findByText(/no tiene requisitos documentales confirmados/),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin información suficiente")).toBeInTheDocument();
    expect(screen.getByText("Presentar factura")).toBeInTheDocument();
    const verify = screen.queryByRole("button", {
      name: "Verificar en página 3",
    });
    expect(Boolean(verify)).toBe(hasActiveVersion);
    expect(insights.refreshClaimInsights).not.toHaveBeenCalled();
  },
);

test("finanzas carga el resumen sin solicitar una explicación automáticamente", async () => {
  renderFinance();
  expect(
    await screen.findByText("No hay movimientos en el período seleccionado."),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("No hay gastos pagados registrados."),
  ).toBeInTheDocument();
  expect(finance.getFinanceSummary).toHaveBeenCalledWith("synthetic-token", {});
  expect(insights.getFinanceInsights).toHaveBeenCalled();
  expect(insights.requestFinanceInsights).not.toHaveBeenCalled();
});

test("muestra finanzas por moneda, registra un pago y filtra sin pedir explicaciones", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      currencies: [colones, { ...colones, currency: "USD", expenses: "7.00" }],
      monthly: [
        {
          month: "2026-12",
          currency: "CRC",
          expenses: "120.00",
          reimbursementsReceived: "25.00",
          categories: { premium: "100.00", copay: "20.00" },
        },
      ],
    },
  });
  const create = jest.fn().mockResolvedValue({ expense: {} });
  jest.mocked(finance.createExpense).mockReturnValue(create);
  renderFinance();

  const crc = await screen.findByRole("heading", { name: "CRC", level: 3 });
  const usd = screen.getByRole("heading", { name: "USD", level: 3 });
  expect(total("Gastos registrados", crc.parentElement!)).toHaveTextContent(
    /₡\s?120,00/,
  );
  expect(total("Gastos registrados", usd.parentElement!)).toHaveTextContent(
    /USD\s?7,00/,
  );
  expect(screen.getByLabelText(/Comparación mensual/)).toBeInTheDocument();

  const form = card("Registrar un gasto");
  change(form.getByLabelText("Descripción"), "Prima sintética");
  change(form.getByLabelText("Monto pagado"), "10.20");
  change(form.getByLabelText("Fecha del movimiento"), "04122026");
  fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));
  await waitFor(() =>
    expect(finance.getFinanceSummary).toHaveBeenCalledTimes(2),
  );
  expect(finance.listExpenses).toHaveBeenCalledTimes(2);
  expect(finance.createExpense).toHaveBeenCalledWith({
    policyId: null,
    claimTrackingId: null,
    expenseType: "premium",
    description: "Prima sintética",
    amount: "10.20",
    currency: "CRC",
    incurredOn: "2026-12-04",
  });
  expect(create).toHaveBeenCalledWith("synthetic-token");
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });

  change(card("Resumen financiero").getByLabelText("Moneda"), "USD");
  await waitFor(() =>
    expect(finance.getFinanceSummary).toHaveBeenLastCalledWith(
      "synthetic-token",
      { currency: "USD" },
    ),
  );
  expect(finance.listExpenses).toHaveBeenLastCalledWith("synthetic-token", {
    currency: "USD",
  });
  await waitFor(() =>
    expect(insights.getFinanceInsights).toHaveBeenLastCalledWith(
      "synthetic-token",
      expect.objectContaining({ currency: "USD" }),
    ),
  );
  expect(insights.requestFinanceInsights).not.toHaveBeenCalled();
});

test("muestra Otros gastos por separado de los gastos de bolsillo", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      currencies: [{ ...colones, outOfPocket: "7.75", other: "3.25" }],
    },
  });
  renderFinance();
  await screen.findByRole("heading", { name: "CRC", level: 3 });
  expect(total("Otros gastos")).toHaveTextContent(/^₡\s?3,25$/);
  expect(total("Gasto directo")).toHaveTextContent(/^₡\s?7,75$/);
});

async function requestExplanation() {
  const button = await screen.findByRole("button", {
    name: "Solicitar análisis",
  });
  // `act` deja resolver la solicitud simulada antes de seguir.
  await act(async () => {
    fireEvent.click(button);
  });
}

test("pide la explicación solo con el botón y rotula su origen y fuente", async () => {
  jest.mocked(insights.requestFinanceInsights).mockResolvedValue(
    financeReply(
      view<FinancialData>("financial", {
        data: financialData({
          summary: "Los gastos registrados suman CRC 120.00.",
          observations: [
            {
              statement: "Abonos recibidos: CRC 25.00.",
              source: "currencies",
            },
          ],
        }),
      }),
    ),
  );
  renderFinance();
  await requestExplanation();
  expect(await screen.findByText("Simulado")).toBeInTheDocument();
  expect(screen.getByText(/^Resultado simulado/)).toBeInTheDocument();
  expect(screen.getByText(/Abonos recibidos: CRC 25.00/)).toHaveTextContent(
    "origen: totales por moneda",
  );
  expect(screen.queryByText(/modo simulated/)).toBeNull();
  expect(insights.requestFinanceInsights).toHaveBeenCalledTimes(1);
  expect(insights.requestFinanceInsights).toHaveBeenCalledWith(
    "synthetic-token",
    {},
  );
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });
});

const LIVE_NOTE = /^Procesado con inteligencia artificial/;
const DISCARDED =
  "La explicación se descartó porque no coincide con los indicadores.";

test.each<
  [string, Partial<InsightView<FinancialData>>, Array<string | RegExp>]
>([
  ["respuesta del modelo real", { mode: "live" }, [LIVE_NOTE]],
  [
    "respuesta sin modelo",
    { mode: "none" },
    [/sin consultar un modelo de inteligencia artificial/],
  ],
  [
    "error del proveedor",
    { status: "failed", reason: "PROVIDER_ERROR", mode: "none" },
    ["No se completó", /No pudimos completar el análisis/],
  ],
  [
    "explicación descartada por el validador",
    { mode: "live", data: financialData({ summary: DISCARDED }) },
    [DISCARDED],
  ],
  [
    "sin información suficiente",
    {
      status: "waiting_user",
      reason: "NO_DATA",
      mode: null,
      generatedAt: null,
      canRequest: false,
      data: null,
    },
    ["Sin información suficiente", /No hay información suficiente/],
  ],
])("presenta la explicación financiera: %s", async (_case, state, expected) => {
  jest
    .mocked(insights.requestFinanceInsights)
    .mockResolvedValue(
      financeReply(
        view<FinancialData>("financial", { data: financialData(), ...state }),
      ),
    );
  renderFinance();
  await requestExplanation();
  for (const text of expected)
    expect(await screen.findByText(text)).toBeInTheDocument();
  if (state.mode !== "live") expect(screen.queryByText(LIVE_NOTE)).toBeNull();
  expect(screen.queryByText("Simulado")).toBeNull();
  expect(screen.queryByRole("list", { name: "Observaciones" })).toBeNull();
  if (state.status === "failed")
    expect(
      screen.getByRole("button", { name: "Reintentar análisis" }),
    ).toBeEnabled();
  if (state.canRequest === false)
    expect(
      screen.queryByRole("button", { name: /(Solicitar|Actualizar) análisis/ }),
    ).toBeNull();
  expect(insights.requestFinanceInsights).toHaveBeenCalledTimes(1);
});

test.each([
  [429, "AI_BUDGET_EXHAUSTED", /presupuesto/],
  [429, "AI_QUOTA_EXCEEDED", /límite diario/],
  [429, "RATE_LIMITED", /Demasiadas solicitudes/],
  [403, "AI_CONSENT_REQUIRED", /Debe autorizar el procesamiento con IA/],
])(
  "muestra el error %i %s en finanzas y reembolsos sin repetir la solicitud",
  async (status, code, expected) => {
    const failure = new ApiError("http", "texto del servidor", {
      status,
      code,
    });
    jest.mocked(insights.requestFinanceInsights).mockRejectedValue(failure);
    jest.mocked(insights.refreshClaimInsights).mockRejectedValue(failure);

    const financePage = renderFinance();
    await requestExplanation();
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
    expect(screen.queryByText(/texto del servidor/)).toBeNull();
    expect(insights.requestFinanceInsights).toHaveBeenCalledTimes(1);
    financePage.unmount();

    renderClaims();
    await openClaim();
    await requestExplanation();
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
    expect(screen.queryByText(/texto del servidor/)).toBeNull();
    expect(insights.refreshClaimInsights).toHaveBeenCalledTimes(1);
  },
);
