import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import FinancePage from "../src/pages/private/FinancePage";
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
  jest
    .mocked(claims.checkClaimDocuments)
    .mockReturnValue(async () => ({ status: "answered" }));
  jest
    .mocked(claims.askClaimAssistant)
    .mockReturnValue(async () => ({ status: "answered", mode: "simulated" }));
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
  jest.mocked(finance.getFinancialInsights).mockResolvedValue({
    summary: "Los gastos registrados suman CRC 120.00.",
    observations: [{ statement: "Abonos recibidos: CRC 25.00." }],
    mode: "simulated",
  });
});

it("permite filtrar, registrar y revisar el seguimiento personal con documentos y agentes", async () => {
  render(<ClaimsPage />);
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
  await waitFor(() => expect(claims.checkClaimDocuments).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText(/Consulta sobre pasos/), {
    target: { value: "¿Qué paso sigue?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
  await waitFor(() => expect(claims.askClaimAssistant).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText("Estado"), {
    target: { value: "approved" },
  });
  fireEvent.change(screen.getByLabelText("Buscar"), {
    target: { value: "sintético" },
  });
  await waitFor(() => expect(claims.listClaims).toHaveBeenCalledTimes(3));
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
  expect(await screen.findByText(/modo simulated/)).toBeInTheDocument();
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
