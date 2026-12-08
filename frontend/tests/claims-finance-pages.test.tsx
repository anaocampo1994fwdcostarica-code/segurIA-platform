import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import FinancePage from "../src/pages/private/FinancePage";
import { ApiError } from "../src/services/api";
import type {
  Answer,
  DocumentCheckReply,
} from "../src/services/intelligenceService";
import type { FinancialInsights } from "../src/services/financeService";
import * as claims from "../src/services/claimsService";
import * as finance from "../src/services/financeService";
import * as insurance from "../src/services/insuranceService";

const mockAuthorized = jest.fn((action: (token: string) => unknown) =>
  action("synthetic-token"),
);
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
jest.mock("../src/services/financeService");
jest.mock("../src/services/insuranceService");

const policy = {
  id: "policy-1",
  policyType: "medical",
  policyNumberMasked: "••••1234",
  startDate: null,
  endDate: null,
  renewalDate: null,
  insurerName: null,
  status: "active",
  currentVersion: null,
  createdAt: "2026-12-01T00:00:00Z",
};
const requirement = {
  id: "requirement-1",
  sourceClauseId: "clause-1",
  title: "Factura",
  description: "Adjunte la factura sintética",
  fulfilled: false,
  fulfilledAt: null,
};
const claim = {
  id: "claim-1",
  policyId: policy.id,
  policyType: "medical",
  claimType: "reimbursement" as const,
  title: "Reembolso sintético",
  description: null,
  status: "partially_approved" as const,
  eventDate: "2026-12-01",
  submittedAt: null,
  nextDeadline: "2026-12-20",
  deadlineDays: 13,
  deadlineStatus: "upcoming" as const,
  amountRequested: "150.00",
  amountApproved: "100.00",
  amountReceived: "25.00",
  currency: "CRC" as const,
  externalReference: null,
  requirements: [requirement],
  documents: [],
  receipts: [
    {
      id: "receipt-1",
      amount: "25.00",
      currency: "CRC",
      receivedOn: "2026-12-03",
      reference: null,
      createdAt: "2026-12-03T12:00:00Z",
    },
  ],
  history: [
    {
      id: "step-1",
      fromStatus: "submitted",
      toStatus: "partially_approved",
      note: "Actualización sintética",
      occurredAt: "2026-12-02T12:00:00Z",
    },
  ],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-02T12:00:00Z",
};
const document = {
  id: "document-1",
  classification: "personal_private",
  category: "invoice",
  filename: "factura-sintetica.pdf",
  mimeType: "application/pdf",
  sizeBytes: 2048,
  sha256: "synthetic-hash",
  status: "ready",
  processingStatus: null,
  createdAt: "2026-12-02T00:00:00Z",
};
const answer: Answer = {
  status: "answered",
  mode: "simulated",
  result: {
    points: [
      {
        statement: "Reúna la factura sintética.",
        citations: [
          {
            ref: "C1",
            type: "clause",
            id: "clause-1",
            quote: "Presentar factura",
            title: "Factura",
            pageNumber: 3,
            sectionRef: null,
            sourceUrl: null,
            verifiedAt: null,
          },
        ],
      },
    ],
    notFound: ["Sin plazo indicado."],
    needsConfirmation: [],
  },
  disclaimer: "Orientación sobre el reclamo.",
};
const check: DocumentCheckReply = {
  status: "answered",
  mode: "none",
  provided: [],
  missing: [
    {
      requirementClauseId: "clause-1",
      title: "Factura pendiente",
      pageNumber: 3,
      quote: "Presentar factura",
    },
  ],
  notes: [],
  disclaimer: "Lista orientativa.",
};
const emptySummary = {
  from: null,
  to: null,
  policyId: null,
  currencies: [],
  monthly: [],
  methodology: "CRC y USD se mantienen separados.",
};
const currencySummary = {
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

const insights: FinancialInsights = {
  status: "answered",
  mode: "simulated",
  metrics: { ...emptySummary, currencies: [currencySummary] },
  summary: "Los gastos registrados suman CRC 120.00.",
  observations: [
    { statement: "Abonos recibidos: CRC 25.00.", source: "currencies" },
  ],
  disclaimer: "No es asesoría financiera.",
};
const SIMULATED = "Modo simulado: no se consultó ningún modelo de IA";

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthorized.mockImplementation((action) => action("synthetic-token"));
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: [claim] });
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [policy] });
  jest.mocked(claims.createClaim).mockReturnValue(async () => ({ claim }));
  jest.mocked(claims.updateClaim).mockReturnValue(async () => ({ claim }));
  jest
    .mocked(claims.fulfillRequirement)
    .mockReturnValue(async () => ({ claim }));
  jest
    .mocked(claims.attachClaimDocument)
    .mockReturnValue(async () => ({ claim }));
  jest.mocked(claims.checkClaimDocuments).mockReturnValue(async () => check);
  jest.mocked(claims.askClaimAssistant).mockReturnValue(async () => answer);
  jest.mocked(claims.recordReceipt).mockReturnValue(async () => ({ claim }));
  jest
    .mocked(insurance.listDocuments)
    .mockResolvedValue({ documents: [document] });
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      currencies: [currencySummary],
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
  jest.mocked(finance.listExpenses).mockResolvedValue({
    expenses: [
      {
        id: "expense-1",
        policyId: policy.id,
        claimTrackingId: null,
        expenseType: "premium",
        description: "Prima sintética",
        amount: "100.00",
        currency: "CRC",
        incurredOn: "2026-12-01",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ],
  });
  jest
    .mocked(finance.createExpense)
    .mockReturnValue(async () => ({ expense: {} as never }));
  jest.mocked(finance.getFinancialInsights).mockResolvedValue(insights);
});

it("permite filtrar, registrar y revisar el seguimiento personal con documentos y agentes", async () => {
  const view = render(<ClaimsPage />);
  expect(await screen.findByText("Reembolso sintético")).toBeInTheDocument();
  expect(screen.getByText("Próximo plazo")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Reembolso sintético"));
  expect(screen.getByText("Requisitos de la póliza")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Documento para/), {
    target: { value: document.id },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar DocumentCheck" }),
  );
  expect(await screen.findByText("Factura pendiente")).toBeInTheDocument();
  expect(screen.getByText(/^Agente determinista:/)).toBeInTheDocument();
  expect(screen.getByText("Página 3")).toBeInTheDocument();
  expect(claims.attachClaimDocument).toHaveBeenCalledWith(
    claim.id,
    document.id,
  );
  await waitFor(() => expect(claims.listClaims).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Consultar" })).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText(/Consulta sobre pasos/), {
    target: { value: "¿Qué paso sigue?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
  expect(
    await screen.findByText("Reúna la factura sintética."),
  ).toBeInTheDocument();
  expect(screen.getByText(SIMULATED)).toBeInTheDocument();
  expect(view.container.querySelector("pre")).toBeNull();
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });
  fireEvent.change(screen.getByLabelText("Estado"), {
    target: { value: "approved" },
  });
  fireEvent.change(screen.getByLabelText("Buscar"), {
    target: { value: "sintético" },
  });
  await waitFor(() => expect(claims.listClaims).toHaveBeenCalledTimes(5));
});

it("registra un reembolso sintético y presenta el aviso cuando no existen pólizas propias", async () => {
  jest
    .mocked(claims.listOwnPolicies)
    .mockResolvedValueOnce({ policies: [] })
    .mockResolvedValue({ policies: [policy] });
  render(<ClaimsPage />);
  expect(
    await screen.findByText(
      "Primero agregue una póliza para asociar su seguimiento.",
    ),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Buscar"), {
    target: { value: "sintético" },
  });
  await screen.findByLabelText("Póliza");
  fireEvent.change(screen.getByLabelText("Póliza"), {
    target: { value: policy.id },
  });
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Caso sintético" },
  });
  fireEvent.change(screen.getByLabelText("Fecha del evento"), {
    target: { value: "2026-12-01" },
  });
  fireEvent.change(screen.getByLabelText("Monto solicitado"), {
    target: { value: "20.00" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar seguimiento" }));
  await waitFor(() => expect(claims.createClaim).toHaveBeenCalled());
});

it("muestra finanzas por moneda, registra pagos y consulta explicaciones simuladas", async () => {
  render(<FinancePage />);
  expect(await screen.findByText("120.00")).toBeInTheDocument();
  expect(screen.getByLabelText(/Comparación mensual/)).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar FinancialInsights" }),
  );
  expect(await screen.findByText(SIMULATED)).toBeInTheDocument();
  expect(screen.getByText(/Abonos recibidos: CRC 25.00/)).toHaveTextContent(
    "fuente: totales por moneda",
  );
  expect(screen.queryByText(/modo simulated/)).not.toBeInTheDocument();
  expect(mockAuthorized).toHaveBeenCalledWith(expect.any(Function), {
    safeToRepeat: false,
  });
  fireEvent.change(screen.getByLabelText("Descripción"), {
    target: { value: "Copago sintético" },
  });
  fireEvent.change(screen.getByLabelText("Monto pagado"), {
    target: { value: "10.20" },
  });
  fireEvent.change(screen.getByLabelText("Fecha del movimiento"), {
    target: { value: "2026-12-04" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));
  await waitFor(() => expect(finance.createExpense).toHaveBeenCalled());
  fireEvent.change(screen.getAllByLabelText("Moneda")[1], {
    target: { value: "USD" },
  });
  await waitFor(() =>
    expect(finance.getFinanceSummary).toHaveBeenCalledWith("synthetic-token", {
      currency: "USD",
    }),
  );
});

it("representa el estado vacío de finanzas sin inventar movimientos", async () => {
  jest
    .mocked(finance.getFinanceSummary)
    .mockResolvedValue({ summary: emptySummary });
  jest.mocked(finance.listExpenses).mockResolvedValue({ expenses: [] });
  render(<FinancePage />);
  expect(
    await screen.findByText("No hay movimientos en el período seleccionado."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("No hay gastos pagados registrados."),
  ).toBeInTheDocument();
});

it("muestra Otros gastos por separado de los gastos de bolsillo", async () => {
  jest.mocked(finance.getFinanceSummary).mockResolvedValue({
    summary: {
      ...emptySummary,
      currencies: [
        {
          ...currencySummary,
          outOfPocket: "7.75",
          other: "3.25",
        },
      ],
    },
  });
  render(<FinancePage />);
  await screen.findByText("Otros gastos");
  expect(screen.getByText("Otros gastos").nextElementSibling).toHaveTextContent(
    "3.25",
  );
  expect(
    screen.getByText("Otros gastos").nextElementSibling,
  ).not.toHaveTextContent("7.75 +");
  expect(
    screen.getByText("Gasto directo", { selector: "dt" }).nextElementSibling,
  ).toHaveTextContent("7.75");
});

it.each([
  ["live", "answered", "DeepSeek real"],
  ["none", "answered", /^Agente determinista:/],
  ["none", "provider_error", "Proveedor no disponible"],
  ["live", "blocked_by_validator", /explicación se descartó/],
  ["none", "insufficient_info", /No hay información suficiente/],
] as const)(
  "identifica FinancialInsights en modo %s con estado %s",
  async (mode, status, expected) => {
    jest.mocked(finance.getFinancialInsights).mockResolvedValue({
      ...insights,
      mode,
      status,
      summary: "",
      observations: [],
      ...(status === "provider_error" && {
        errorCode: "AI_QUOTA_EXCEEDED",
        notice: "Alcanzó su cuota diaria: no hubo explicación.",
        metrics: emptySummary,
      }),
    });
    render(<FinancePage />);
    fireEvent.click(
      screen.getByRole("button", { name: "Consultar FinancialInsights" }),
    );
    expect(await screen.findByText(expected)).toBeInTheDocument();
    if (status === "provider_error") {
      expect(screen.getByText(/Alcanzó su cuota diaria/)).toBeInTheDocument();
      expect(screen.queryByText("DeepSeek real")).not.toBeInTheDocument();
    }
  },
);

it.each([
  [429, "AI_BUDGET_EXHAUSTED", /presupuesto/],
  [429, "AI_QUOTA_EXCEEDED", /límite diario/],
  [429, "RATE_LIMITED", /Demasiadas solicitudes/],
  [403, "AI_CONSENT_REQUIRED", /en la sección Agentes IA/],
])(
  "muestra el error %i %s en finanzas y reembolsos",
  async (status, code, expected) => {
    const failure = new ApiError("http", "texto del servidor", {
      status,
      code,
    });
    jest.mocked(finance.getFinancialInsights).mockRejectedValue(failure);
    jest.mocked(claims.askClaimAssistant).mockReturnValue(async () => {
      throw failure;
    });
    jest.mocked(claims.checkClaimDocuments).mockReturnValue(async () => {
      throw failure;
    });
    const view = render(<FinancePage />);
    fireEvent.click(
      screen.getByRole("button", { name: "Consultar FinancialInsights" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
    view.unmount();

    render(<ClaimsPage />);
    fireEvent.click(await screen.findByText("Reembolso sintético"));
    fireEvent.change(screen.getByLabelText(/Consulta sobre pasos/), {
      target: { value: "¿Qué paso sigue?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
    fireEvent.click(
      screen.getByRole("button", { name: "Consultar DocumentCheck" }),
    );
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
  },
);

it("abre la cita en la versión vigente y avisa si no hay requisitos confirmados", async () => {
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({
    policies: [
      {
        ...policy,
        currentVersion: {
          id: "version-1",
          versionNumber: 1,
          effectiveFrom: "2026-01-01",
          status: "active",
          document,
        },
      },
    ],
  });
  jest.mocked(claims.listClaims).mockResolvedValue({
    claims: [
      {
        ...claim,
        requirements: [{ ...requirement, sourceClauseId: null }],
      },
    ],
  });
  render(<ClaimsPage />);
  fireEvent.click(await screen.findByText("Reembolso sintético"));
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar DocumentCheck" }),
  );
  expect(
    screen.getByText(/no tiene requisitos documentales confirmados/),
  ).toBeInTheDocument();
  expect(claims.checkClaimDocuments).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Consulta sobre pasos/), {
    target: { value: "¿Qué paso sigue?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
  expect(
    await screen.findByRole("button", { name: "Verificar en página 3" }),
  ).toBeInTheDocument();
});

it("adjunta un documento al trámite sin consultar IA y traduce el tipo de póliza", async () => {
  render(<ClaimsPage />);
  fireEvent.click(await screen.findByText("Reembolso sintético"));
  expect(
    screen.getByRole("option", { name: "Médico · ••••1234" }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Documento a adjuntar"), {
    target: { value: document.id },
  });
  fireEvent.click(screen.getByRole("button", { name: "Adjuntar documento" }));
  expect(
    await screen.findByText("Documento adjuntado al seguimiento."),
  ).toBeInTheDocument();
  expect(claims.attachClaimDocument).toHaveBeenCalledWith(
    claim.id,
    document.id,
  );
  expect(claims.checkClaimDocuments).not.toHaveBeenCalled();
});
