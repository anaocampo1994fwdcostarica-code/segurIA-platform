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
  careType: "general",
  careLabel: "Consulta general",
  providerName: "Consultorio sintético",
  amountPaidProvider: "20.00",
  submittedOn: null,
  trackingNumber: null,
  finance: {
    costOriginal: "20.00",
    costSource: "provider",
    amountRequested: "20.00",
    amountApproved: null,
    amountReceived: "0.00",
    approvedPending: null,
    unrecovered: "20.00",
    unrecoveredIsFinal: false,
    recoveredPercent: 0,
  },
  requirements: [],
  documents: [],
  receipts: [],
  history: [],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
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
const change = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

// InsightPanel enlaza con el Centro de Privacidad: las páginas necesitan un router.
const renderFinance = () =>
  render(
    <MemoryRouter>
      <FinancePage />
    </MemoryRouter>,
  );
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
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [claim] });
  jest
    .mocked(finance.getFinanceSummary)
    .mockResolvedValue({ summary: emptySummary });
  jest.mocked(finance.listExpenses).mockResolvedValue({ expenses: [] });
  jest.mocked(insights.getClaimInsights).mockResolvedValue(claimInsights());
  jest.mocked(insights.getFinanceInsights).mockResolvedValue(financeReply());
});

test("finanzas carga el resumen sin solicitar una explicación automáticamente", async () => {
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [] });
  renderFinance();
  expect(
    await screen.findByText("No hay movimientos en el período seleccionado."),
  ).toBeInTheDocument();
  expect(finance.getFinanceSummary).toHaveBeenCalledWith(
    "synthetic-token",
    expect.objectContaining({
      from: expect.any(String),
      to: expect.any(String),
    }),
  );
  expect(insights.getFinanceInsights).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "Resumen inteligente" }));
  await waitFor(() => expect(insights.getFinanceInsights).toHaveBeenCalled());
  expect(insights.requestFinanceInsights).not.toHaveBeenCalled();
});

test("los movimientos muestran estados con insignia y abren el detalle accesible", async () => {
  renderFinance();
  const table = await screen.findByRole("table", {
    name: "Movimientos financieros de su período seleccionado",
  });
  expect(within(table).getByText("Consulta general")).toBeInTheDocument();
  expect(within(table).getByText("En preparación")).toBeInTheDocument();
  fireEvent.click(
    within(table).getByRole("button", {
      name: "Ver detalle de Consulta general",
    }),
  );
  const detail = screen.getByRole("dialog", { name: "Consulta general" });
  expect(within(detail).getByText("Consultorio sintético")).toBeInTheDocument();
  fireEvent.click(
    within(detail).getByRole("button", { name: "Cerrar detalle" }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Ver detalle de Consulta general" }),
    ).toHaveFocus(),
  );
});

test("la tabla de movimientos pagina los registros", async () => {
  jest.mocked(claims.listClaims).mockResolvedValue({
    claims: Array.from({ length: 9 }, (_, index) => ({
      ...claim,
      id: `claim-${index}`,
      careLabel: `Consulta ${index}`,
    })),
  });
  renderFinance();
  const table = await screen.findByRole("table", {
    name: "Movimientos financieros de su período seleccionado",
  });
  expect(table.querySelectorAll("tbody tr")).toHaveLength(8);
  fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
  expect(table.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(
    screen.getByText(/Mostrando 9 – 9 de 9 movimientos/),
  ).toBeInTheDocument();
});

test("los filtros admiten moneda, póliza y período personalizado", async () => {
  renderFinance();
  await screen.findByRole("tab", { name: "Movimientos" });
  change(screen.getByLabelText("Póliza"), policy.id);
  change(screen.getByLabelText("Moneda"), "CRC");
  change(screen.getByLabelText("Período"), "range");
  change(screen.getByLabelText("Desde"), "01/09/2026");
  change(screen.getByLabelText("Hasta"), "15/12/2026");
  await waitFor(() =>
    expect(finance.getFinanceSummary).toHaveBeenLastCalledWith(
      "synthetic-token",
      expect.objectContaining({
        from: "2026-09-01",
        to: "2026-12-15",
        currency: "CRC",
      }),
    ),
  );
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

  expect(await screen.findAllByText("Total registrado")).toHaveLength(2);
  expect(screen.getByLabelText(/Evolución mensual en CRC/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Evolución mensual en USD/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Registrar gasto" }));
  const form = within(
    screen.getByRole("dialog", { name: "Registrar un gasto" }),
  );
  change(form.getByLabelText("Descripción"), "Prima sintética");
  change(form.getByLabelText("Monto pagado"), "10.20");
  change(form.getByLabelText("Fecha del movimiento"), "04122026");
  fireEvent.click(form.getByRole("button", { name: "Registrar gasto" }));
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

  change(screen.getByLabelText("Moneda"), "USD");
  await waitFor(() =>
    expect(finance.getFinanceSummary).toHaveBeenLastCalledWith(
      "synthetic-token",
      expect.objectContaining({
        currency: "USD",
        from: expect.any(String),
        to: expect.any(String),
      }),
    ),
  );
  expect(finance.listExpenses).toHaveBeenLastCalledWith("synthetic-token", {
    from: expect.any(String),
    to: expect.any(String),
    currency: "USD",
  });
  fireEvent.click(screen.getByRole("tab", { name: "Resumen inteligente" }));
  await waitFor(() =>
    expect(insights.getFinanceInsights).toHaveBeenLastCalledWith(
      "synthetic-token",
      expect.objectContaining({ currency: "USD" }),
    ),
  );
  expect(insights.requestFinanceInsights).not.toHaveBeenCalled();
});

test("muestra el saldo pendiente por moneda con su explicación", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      balances: [
        {
          currency: "CRC",
          requested: "500.00",
          received: "100.00",
          unrecognized: "50.00",
          pendingBalance: "350.00",
          notPresented: "25.00",
        },
        {
          currency: "USD",
          requested: "80.00",
          received: "0.00",
          unrecognized: "0.00",
          pendingBalance: "80.00",
          notPresented: "0.00",
        },
      ],
    },
  });
  renderFinance();
  fireEvent.click(screen.getByRole("tab", { name: "Detalle por categoría" }));
  await screen.findByRole("heading", {
    level: 3,
    name: "Saldos de reembolsos",
  });
  expect(
    screen.getByText(
      /^Saldo pendiente = solicitado − recibido − no reconocido \(estimado\)/,
    ),
  ).toBeInTheDocument();
  expect(screen.getAllByText("No reconocido (estimado)")).toHaveLength(2);
  expect(screen.getAllByText("Pendiente de presentar")).toHaveLength(2);
  const pending = screen.getAllByText("Saldo pendiente", { selector: "dt" });
  expect(pending.map((term) => term.nextElementSibling?.textContent)).toEqual([
    expect.stringMatching(/350,00/),
    expect.stringMatching(/80,00/),
  ]);
});

test("muestra aparte lo aprobado pendiente de pago, con su fórmula", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      claimSpend: [{ currency: "CRC", approvedPending: "125.00" }],
    },
  });
  renderFinance();
  fireEvent.click(screen.getByRole("tab", { name: "Detalle por categoría" }));
  await screen.findByRole("heading", {
    level: 3,
    name: "Aprobado pendiente de pago",
  });
  expect(
    screen.getByText(/^Aprobado pendiente de pago = aprobado − recibido/),
  ).toBeInTheDocument();
  expect(screen.getByText(/CRC:.*125,00/)).toBeInTheDocument();
});

test("muestra Otros gastos por separado de los gastos de bolsillo", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      currencies: [{ ...colones, outOfPocket: "7.75", other: "3.25" }],
    },
  });
  renderFinance();
  fireEvent.click(screen.getByRole("tab", { name: "Detalle por categoría" }));
  await screen.findAllByRole("heading", {
    name: "Gastos por tipo de movimiento",
  });
  const categoryPanel = screen
    .getAllByRole("heading", { name: "Gastos por tipo de movimiento" })[1]!
    .closest("section")!;
  expect(within(categoryPanel).getByRole("table")).toBeInTheDocument();
  expect(
    within(categoryPanel).getByRole("row", { name: /Otros gastos/ }),
  ).toHaveTextContent(/3,25/);
  expect(
    within(categoryPanel).getByRole("row", { name: /Gastos directos/ }),
  ).toHaveTextContent(/7,75/);
});

async function requestExplanation() {
  fireEvent.click(screen.getByRole("tab", { name: "Resumen inteligente" }));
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
    expect.objectContaining({
      from: expect.any(String),
      to: expect.any(String),
    }),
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
  "muestra el error %i %s en finanzas sin repetir la solicitud",
  async (status, code, expected) => {
    const failure = new ApiError("http", "texto del servidor", {
      status,
      code,
    });
    jest.mocked(insights.requestFinanceInsights).mockRejectedValue(failure);
    jest.mocked(insights.refreshClaimInsights).mockRejectedValue(failure);

    renderFinance();
    await requestExplanation();
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
    expect(screen.queryByText(/texto del servidor/)).toBeNull();
    expect(insights.requestFinanceInsights).toHaveBeenCalledTimes(1);
  },
);
