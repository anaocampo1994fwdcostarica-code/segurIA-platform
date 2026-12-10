// Un fallo de la API muestra el mensaje con «Reintentar»; nunca una lista vacía ni cifras en cero.
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DocumentReviewStatus from "../src/components/insights/DocumentReviewStatus";
import AssistancePage from "../src/pages/private/AssistancePage";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import FinancePage from "../src/pages/private/FinancePage";
import InsuranceProductsPage from "../src/pages/private/InsuranceProductsPage";
import { PolicyDetailPage } from "../src/pages/private/PoliciesPage";
import * as assistance from "../src/services/assistanceService";
import * as claims from "../src/services/claimsService";
import * as finance from "../src/services/financeService";
import * as insights from "../src/services/insightsService";
import * as insurance from "../src/services/insuranceService";

const mockAuth = {
  authorized: (operation: (token: string) => unknown) =>
    Promise.resolve(operation("synthetic-token")),
  user: { role: "insured" },
};
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/assistanceService");
jest.mock("../src/services/claimsService");
jest.mock("../src/services/financeService");
jest.mock("../src/services/insightsService");
jest.mock("../src/services/insuranceService");

const offline = new Error("sin red");
const page = (node: ReactNode, path = "/") =>
  render(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
const retryAll = () =>
  screen
    .getAllByRole("button", { name: "Reintentar" })
    .forEach((button) => fireEvent.click(button));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [] });
});

it("Finanzas: no fabrica un resumen vacío y se recupera al reintentar", async () => {
  jest
    .mocked(finance.getFinanceSummary)
    .mockRejectedValueOnce(offline)
    .mockResolvedValue({
      summary: {
        from: null,
        to: null,
        policyId: null,
        currencies: [],
        monthly: [],
        methodology: "",
      },
    });
  jest
    .mocked(finance.listExpenses)
    .mockRejectedValueOnce(offline)
    .mockResolvedValue({ expenses: [] });
  jest
    .mocked(insights.getFinanceInsights)
    .mockReturnValue(new Promise(() => {}));
  page(<FinancePage />);
  expect(
    await screen.findByText("No pudimos cargar sus finanzas."),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("No pudimos cargar sus movimientos."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/No hay movimientos/)).toBeNull();
  expect(screen.queryByText(/No hay gastos pagados/)).toBeNull();
  retryAll();
  expect(await screen.findByText(/No hay movimientos/)).toBeInTheDocument();
  expect(await screen.findByText(/No hay gastos pagados/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("Reembolsos: ni «sin seguimientos» ni «agregue una póliza» cuando falla", async () => {
  jest
    .mocked(claims.listClaims)
    .mockRejectedValueOnce(offline)
    .mockResolvedValue({ claims: [] });
  jest.mocked(claims.listOwnPolicies).mockRejectedValueOnce(offline);
  page(<ClaimsPage />);
  expect(
    await screen.findByText("No pudimos cargar sus seguimientos."),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("No pudimos cargar sus pólizas y documentos."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Aún no tiene seguimientos/)).toBeNull();
  expect(screen.queryByText(/Primero agregue una póliza/)).toBeNull();
  retryAll();
  expect(
    await screen.findByText(/Aún no tiene seguimientos/),
  ).toBeInTheDocument();
  expect(
    await screen.findByText(/Primero agregue una póliza/),
  ).toBeInTheDocument();
});

it.each([
  [
    "Documentos",
    () => <DocumentsPage />,
    () => jest.mocked(insurance.listDocuments),
    { documents: [] },
    "No pudimos cargar sus documentos.",
    "Aún no hay documentos.",
  ],
  [
    "Productos",
    () => <InsuranceProductsPage />,
    () => jest.mocked(insurance.listInsuranceProducts),
    { products: [] },
    "No pudimos cargar los productos de su organización.",
    "Aún no hay productos.",
  ],
])("%s: error con reintento", async (_name, node, mock, ok, error, empty) => {
  (mock() as jest.Mock).mockRejectedValueOnce(offline).mockResolvedValue(ok);
  page(node());
  expect(await screen.findByText(error)).toBeInTheDocument();
  expect(screen.queryByText(empty)).toBeNull();
  retryAll();
  expect(await screen.findByText(empty)).toBeInTheDocument();
});

it("Detalle de póliza: ofrece reintentar y muestra fechas DD/MM/AAAA", async () => {
  jest
    .mocked(insurance.getPolicy)
    .mockRejectedValueOnce(offline)
    .mockResolvedValue({
      policy: {
        id: "policy-1",
        policyType: "medical",
        policyNumber: "SINT-1",
        insurerName: null,
        status: "active",
        startDate: "2026-01-01",
        endDate: null,
        renewalDate: null,
        premiumAmount: null,
        currency: null,
        versions: [],
      } as never,
    });
  page(
    <Routes>
      <Route path="/polizas/:policyId" element={<PolicyDetailPage />} />
    </Routes>,
    "/polizas/policy-1",
  );
  expect(
    await screen.findByText("No pudimos cargar esta póliza."),
  ).toBeInTheDocument();
  retryAll();
  expect(await screen.findByText("01/01/2026")).toBeInTheDocument();
});

it("Directorio: mientras carga o falla no afirma que no hay proveedores", async () => {
  jest
    .mocked(assistance.getProviders)
    .mockRejectedValueOnce(offline)
    .mockResolvedValue({ providers: [] });
  page(<AssistancePage />, "/asegurado/proveedores");
  expect(screen.queryByText(/No hay proveedores/)).toBeNull();
  expect(
    await screen.findByText("No pudimos cargar el directorio."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/No hay proveedores/)).toBeNull();
  retryAll();
  expect(await screen.findByText(/No hay proveedores/)).toBeInTheDocument();
});

it.each([
  ["simulated", "Simulado"],
  ["none", /Sin modelo de inteligencia artificial/],
] as const)("la revisión documental indica su origen (%s)", (mode, text) => {
  render(
    <DocumentReviewStatus
      item={{
        documentId: "doc-1",
        context: { type: "policy" },
        status: "ready",
        reviewedAt: "2026-12-05T15:00:00.000Z",
        mode,
      }}
    />,
  );
  expect(screen.getByText("Revisado")).toBeInTheDocument();
  expect(screen.getByText(text)).toBeInTheDocument();
});
