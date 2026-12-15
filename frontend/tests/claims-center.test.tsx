import { isSafeEmail, buildMailto } from "../src/components/claims/claimRules";
// Mis reembolsos: indicadores, lista, modales, detalle y acciones. Datos sintéticos; los
// servicios están simulados. Nada de esto llama a IA salvo el botón explícito de orientación.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import { ApiError } from "../src/services/api";
import * as claims from "../src/services/claimsService";
import * as insurance from "../src/services/insuranceService";

const mockAuthorized = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => ({ authorized: mockAuthorized, user: { role: "insured" } }),
}));
jest.mock("../src/auth/sessionCoordinator", () => ({
  StaleSessionError: class StaleSessionError extends Error {},
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/claimsService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/services/insightsService");
jest.mock("../src/components/insights/ClaimInsights", () => ({
  __esModule: true,
  default: ({ claimId }: { claimId: string }) => (
    <div>Orientación simulada de {claimId}</div>
  ),
}));
jest.mock("../src/components/claims/ClaimExpedient", () => ({
  __esModule: true,
  default: ({ claimId }: { claimId: string }) => (
    <div>Editor documental de {claimId}</div>
  ),
}));
jest.mock("../src/components/insights/DocumentReviewStatus", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../src/components/pdf/PdfFilePicker", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../src/components/pdf/PdfViewer", () => ({
  __esModule: true,
  default: () => null,
}));

const policy = {
  id: "policy-1",
  policyType: "medical",
  policyNumberMasked: "••••1234",
  insurerName: "Aseguradora Sintética",
  status: "active",
  currentVersion: null,
} as unknown as insurance.PolicySummary;

const finance = (
  overrides: Partial<claims.ClaimFinance> = {},
): claims.ClaimFinance => ({
  costOriginal: "45000.00",
  costSource: "provider",
  amountRequested: "36000.00",
  amountApproved: null,
  amountReceived: "0.00",
  approvedPending: null,
  unrecovered: "45000.00",
  unrecoveredIsFinal: false,
  recoveredPercent: 0,
  ...overrides,
});
const claimFixture = (
  overrides: Partial<claims.ClaimTracking> = {},
): claims.ClaimTracking => ({
  id: "claim-1",
  policyId: policy.id,
  policyType: "medical",
  claimType: "reimbursement",
  title: "Psicología",
  description: null,
  status: "draft",
  eventDate: "2026-01-10",
  submittedAt: null,
  nextDeadline: null,
  deadlineDays: null,
  deadlineStatus: "none",
  amountRequested: "36000.00",
  amountApproved: null,
  amountReceived: "0.00",
  currency: "CRC",
  externalReference: null,
  careType: "psychology",
  careLabel: "Psicología",
  providerName: "Clínica Sintética",
  amountPaidProvider: "45000.00",
  submittedOn: null,
  trackingNumber: null,
  finance: finance(),
  requirements: [],
  documents: [],
  receipts: [],
  history: [],
  createdAt: "2026-01-10T00:00:00Z",
  updatedAt: "2026-01-10T00:00:00Z",
  ...overrides,
});
const paidClaim = claimFixture({
  id: "claim-paid",
  status: "paid",
  trackingNumber: "RE-2026-0001",
  submittedOn: "2026-01-12",
  amountApproved: "36000.00",
  amountReceived: "36000.00",
  finance: finance({
    amountApproved: "36000.00",
    amountReceived: "36000.00",
    approvedPending: "0.00",
    unrecovered: "9000.00",
    unrecoveredIsFinal: true,
    recoveredPercent: 80,
  }),
});
const approvedClaim = claimFixture({
  id: "claim-approved",
  status: "approved",
  trackingNumber: "RE-2026-0002",
  submittedOn: "2026-01-12",
  amountApproved: "36000.00",
  finance: finance({
    amountApproved: "36000.00",
    approvedPending: "36000.00",
  }),
});
const summary: claims.ClaimsSummary = {
  totalCount: 4,
  paidCount: 2,
  openCount: 2,
  byCurrency: [
    {
      currency: "CRC",
      count: 3,
      paidCount: 2,
      openCount: 1,
      totalRequested: "108000.00",
      totalReceived: "72000.00",
      openRequested: "36000.00",
      approvedPending: "0.00",
      totalCost: "135000.00",
    },
    {
      currency: "USD",
      count: 1,
      paidCount: 0,
      openCount: 1,
      totalRequested: "100.00",
      totalReceived: "0.00",
      openRequested: "100.00",
      approvedPending: "0.00",
      totalCost: "120.00",
    },
  ],
};
const emailDraft = (
  overrides: Partial<claims.ClaimEmailDraft> = {},
): { draft: claims.ClaimEmailDraft } => ({
  draft: {
    recipient: null,
    contacts: [],
    subject: "Solicitud de reembolso",
    body: "Estimados señores",
    ...overrides,
  },
});

function Where() {
  const location = useLocation();
  return (
    <output data-testid="where">{location.pathname + location.search}</output>
  );
}
const renderPage = (
  path:
    | string
    | {
        pathname: string;
        search: string;
        state: unknown;
      } = "/asegurado/reembolsos",
) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/asegurado/reembolsos" element={<ClaimsPage />} />
        <Route path="/asegurado/documentos" element={<DocumentsPage />} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
/** Abre el reembolso por dirección y entra al trámite completo desde el panel compacto. */
async function renderFull(path: string) {
  renderPage(path);
  await userEvent.click(
    await screen.findByRole("button", { name: "Ver trámite completo" }),
  );
}
const all = () => [claimFixture(), paidClaim, approvedClaim];

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthorized.mockImplementation((action: (token: string) => unknown) =>
    action("synthetic-token"),
  );
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [policy] });
  jest.mocked(claims.getClaimsSummary).mockResolvedValue({ summary });
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: all() });
  jest.mocked(claims.getClaim).mockImplementation(async (_token, id) => ({
    claim: all().find((item) => item.id === id) as claims.ClaimTracking,
  }));
  jest.mocked(claims.listClaimExpedient).mockResolvedValue({
    expedient: {
      insurer: { name: null, verification: "not_verified" },
      documents: [],
      versions: [],
    },
  });
  jest.mocked(claims.getClaimEmailDraft).mockResolvedValue(emailDraft());
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
});

describe("indicadores y lista", () => {
  test("organiza Estado, Periodo y el buscador en una fila y agrupa el resto en «Más filtros»", async () => {
    const user = userEvent.setup();
    renderPage();
    const form = screen.getByRole("search", {
      name: "Buscar y filtrar reembolsos",
    });
    const search = within(form).getByRole("searchbox", { name: "Buscar" });
    expect(search).toHaveAttribute(
      "placeholder",
      "Buscar por servicio o número de solicitud",
    );
    expect(within(form).getByLabelText("Estado")).toBeInTheDocument();
    expect(within(form).getByLabelText("Periodo")).toBeInTheDocument();
    const more = within(form).getByRole("button", { name: /Más filtros/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(
      within(form).queryByRole("combobox", { name: "Aseguradora" }),
    ).toBeNull();
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    for (const label of ["Tipo de atención", "Aseguradora"]) {
      expect(within(form).getByLabelText(label)).toBeVisible();
    }
  });

  test("muestra una línea por moneda y «2 de 4» sin sumar CRC con USD", async () => {
    renderPage();
    const list = await screen.findByRole("list", {
      name: "Indicadores de sus reembolsos",
    });
    expect(within(list).getByText("Total solicitado")).toBeInTheDocument();
    expect(await within(list).findByText(/108\s?000,00/)).toBeInTheDocument();
    expect(
      within(list).getAllByText(/USD\s?100,00/, { selector: "strong" }),
    ).toHaveLength(2);
    expect(within(list).getByText("2 de 4")).toBeInTheDocument();
    expect(
      within(list).getByText(
        "No incluye montos ya aprobados pendientes de pago",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/SegurIA no tramita ni aprueba reembolsos/),
    ).toBeInTheDocument();
  });

  test("tabla con número de seguimiento, fecha, importes y estado en texto", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    const [draft, paid] = rows as [HTMLElement, HTMLElement];
    expect(within(draft).getByText("Pendiente de asignar")).toBeInTheDocument();
    expect(within(draft).getByText("En preparación")).toBeInTheDocument();
    expect(within(draft).getByText("10/01/2026")).toBeInTheDocument();
    expect(within(paid).getByText("Pagado")).toBeInTheDocument();
    expect(within(paid).getByText("RE-2026-0001")).toBeInTheDocument();
    expect(within(paid).getByText("12/01/2026")).toBeInTheDocument();
  });

  test("sin reembolsos: ₡0,00, «0 de 0» y mensaje para crear el primero", async () => {
    jest.mocked(claims.listClaims).mockResolvedValue({ claims: [] });
    jest.mocked(claims.getClaimsSummary).mockResolvedValue({
      summary: { totalCount: 0, paidCount: 0, openCount: 0, byCurrency: [] },
    });
    renderPage();
    expect(await screen.findByText("0 de 0")).toBeInTheDocument();
    expect(screen.getAllByText(/₡\s?0,00/).length).toBeGreaterThan(0);
    expect(
      await screen.findByText(
        /Pulse «Registrar reembolso» para anotar el primero/,
      ),
    ).toBeInTheDocument();
  });

  test("vacío por filtros: mensaje y «Limpiar filtros»", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");
    jest.mocked(claims.listClaims).mockResolvedValue({ claims: [] });
    await user.selectOptions(screen.getByLabelText("Estado"), "group:paid");
    expect(
      await screen.findByText("No hay reembolsos con esos filtros."),
    ).toBeInTheDocument();
    expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
      group: "paid",
    });
    jest
      .mocked(claims.listClaims)
      .mockResolvedValue({ claims: [claimFixture()] });
    const clear = screen.getAllByRole("button", { name: "Limpiar filtros" });
    await user.click(clear[clear.length - 1] as HTMLElement);
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  test("el buscador espera antes de consultar", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");
    await user.type(
      screen.getByRole("searchbox", { name: "Buscar" }),
      "RE-2026",
    );
    await waitFor(() =>
      expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
        q: "RE-2026",
      }),
    );
    const withQuery = jest
      .mocked(claims.listClaims)
      .mock.calls.filter(([, filters]) => filters?.q);
    expect(withQuery).toHaveLength(1);
  });
});

describe("Nuevo reembolso", () => {
  test("se abre solo con el botón, valida solicitado ≤ pagado y guarda sin número de seguimiento", async () => {
    const user = userEvent.setup();
    const created = claimFixture({ id: "claim-new" });
    jest
      .mocked(claims.createClaim)
      .mockReturnValue(async () => ({ claim: created }));
    jest.mocked(claims.getClaim).mockResolvedValue({ claim: created });
    renderPage();
    await screen.findByRole("table");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Registrar reembolso" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Nuevo reembolso",
    });
    expect(within(dialog).queryByLabelText(/seguimiento/i)).toBeNull();

    await user.click(
      within(dialog).getByRole("button", { name: "Guardar reembolso" }),
    );
    expect(
      within(dialog).getByText("Seleccione el tipo de atención."),
    ).toBeInTheDocument();
    expect(claims.createClaim).not.toHaveBeenCalled();

    await user.selectOptions(
      within(dialog).getByLabelText("Póliza"),
      policy.id,
    );
    await user.selectOptions(
      within(dialog).getByLabelText("Tipo de atención"),
      "psychology",
    );
    await user.type(
      within(dialog).getByLabelText("Fecha de atención"),
      "10012026",
    );
    await user.type(
      within(dialog).getByLabelText("Proveedor"),
      "Clínica Sintética",
    );
    await user.type(
      within(dialog).getByLabelText("Monto pagado al proveedor"),
      "45000",
    );
    await user.type(
      within(dialog).getByLabelText("Monto que solicita recuperar"),
      "50000",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar reembolso" }),
    );
    expect(
      within(dialog).getByText(
        "El monto solicitado no puede ser mayor que lo pagado al proveedor.",
      ),
    ).toBeInTheDocument();
    expect(claims.createClaim).not.toHaveBeenCalled();

    const requested = within(dialog).getByLabelText(
      "Monto que solicita recuperar",
    );
    await user.clear(requested);
    await user.type(requested, "36000");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar reembolso" }),
    );
    await waitFor(() => expect(claims.createClaim).toHaveBeenCalledTimes(1));
    expect(claims.createClaim).toHaveBeenCalledWith({
      policyId: policy.id,
      careType: "psychology",
      eventDate: "2026-01-10",
      providerName: "Clínica Sintética",
      amountPaidProvider: "45000.00",
      amountRequested: "36000.00",
      currency: "CRC",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent(
        "reembolso=claim-new",
      ),
    );
  });

  test("avisa si no hay pólizas y enlaza a Analizar mi póliza", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [] });
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Registrar reembolso" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText(/Primero agregue una póliza/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: /Analizar mi póliza/ }),
    ).toHaveAttribute("href", "/asegurado/polizas");
  });

  test("llega prellenado desde el preanálisis y mapea un tipo de atención exacto", async () => {
    renderPage({
      pathname: "/asegurado/reembolsos",
      search: "?policyId=policy-1&title=Psicolog%C3%ADa&eventDate=2026-01-05",
      state: { description: "Sesión" },
    });
    const dialog = await screen.findByRole("dialog", {
      name: "Nuevo reembolso",
    });
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Póliza")).toHaveValue("policy-1"),
    );
    expect(within(dialog).getByLabelText("Tipo de atención")).toHaveValue(
      "psychology",
    );
    expect(within(dialog).getByLabelText("Fecha de atención")).toHaveValue(
      "05/01/2026",
    );
    // El texto libre del preanálisis no se traslada: quedaría guardado en el trámite.
    expect(
      within(dialog).getByLabelText("Observaciones (opcional)"),
    ).toHaveValue("");
  });

  test("un título que no coincide deja el tipo de atención en blanco", async () => {
    renderPage("/asegurado/reembolsos?title=Consulta%20rara&policyId=policy-1");
    const dialog = await screen.findByRole("dialog", {
      name: "Nuevo reembolso",
    });
    expect(within(dialog).getByLabelText("Tipo de atención")).toHaveValue("");
  });
});

describe("detalle", () => {
  test("muestra el 80 % recuperado (36 000 de 45 000) con su ayuda", async () => {
    await renderFull("/asegurado/reembolsos?reembolso=claim-paid");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Psicología" }),
    ).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", {
      name: "Porcentaje recuperado",
    });
    expect(bar).toHaveAttribute("aria-valuenow", "80");
    expect(screen.getByText("80 %")).toBeInTheDocument();
    expect(
      screen.getByText("Recibido ÷ pagado al proveedor"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Costo original (pagado al proveedor)")
        .nextElementSibling,
    ).toHaveTextContent(/45\s?000,00/);
    expect(
      screen.getByText("Monto recibido").nextElementSibling,
    ).toHaveTextContent(/36\s?000,00/);
    expect(
      screen.getByText("Gasto personal no recuperado"),
    ).toBeInTheDocument();
    expect(claims.getClaimEmailDraft).not.toHaveBeenCalled();
  });

  test("antes de saberse final rotula «por ahora no recuperado» y marca lo estimado", async () => {
    jest.mocked(claims.getClaim).mockResolvedValue({
      claim: claimFixture({ finance: finance({ costSource: "requested" }) }),
    });
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    expect(
      await screen.findByText("Gasto personal por ahora no recuperado"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/estimado con el monto solicitado/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Monto aprobado").nextElementSibling,
    ).toHaveTextContent("Pendiente");
  });

  test("las pestañas se cambian con el teclado y Seguimiento lista historial y pagos", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.getClaim).mockResolvedValue({
      claim: claimFixture({
        history: [
          {
            id: "h1",
            fromStatus: null,
            toStatus: "draft",
            note: null,
            occurredAt: "2026-01-10T10:00:00Z",
          },
        ],
        receipts: [
          {
            id: "r1",
            amount: "10000.00",
            currency: "CRC",
            receivedOn: "2026-02-01",
            reference: "TRF-1",
            createdAt: "2026-02-01T00:00:00Z",
          },
        ],
      }),
    });
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    const first = await screen.findByRole("tab", { name: "Resumen" });
    first.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(
      screen.getByRole("tab", { name: "Seguimiento", selected: true }),
    ).toHaveFocus();
    expect(screen.getByText(/Ref\. TRF-1/)).toBeInTheDocument();
  });

  test("Requisitos sin datos muestra el mensaje y no monta el editor documental", async () => {
    const user = userEvent.setup();
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(await screen.findByRole("tab", { name: "Requisitos" }));
    expect(
      screen.getByText(
        "Esta póliza no tiene requisitos registrados para este trámite.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Editor documental/)).toBeNull();
  });

  test("«Preparar documentación» enlaza a Mis documentos con el identificador", async () => {
    const user = userEvent.setup();
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(await screen.findByRole("tab", { name: "Documentos" }));
    const link = screen.getByRole("link", { name: "Preparar documentación" });
    expect(link).toHaveAttribute(
      "href",
      "/asegurado/documentos?reembolso=claim-1",
    );
    expect(
      await screen.findByText(/Aún no hay expediente consolidado/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Descargar expediente" }),
    ).toBeDisabled();
    await user.click(link);
    expect(
      await screen.findByText("Editor documental de claim-1"),
    ).toBeInTheDocument();
  });

  test("la orientación con IA solo se pide con el botón; los contactos se cargan al abrir la pestaña", async () => {
    const user = userEvent.setup();
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(await screen.findByRole("tab", { name: "Orientación" }));
    expect(
      await screen.findByText(/aún no tiene contactos registrados/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Orientación simulada/)).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Obtener orientación del trámite" }),
    );
    expect(
      screen.getByText("Orientación simulada de claim-1"),
    ).toBeInTheDocument();
  });
});

describe("acciones", () => {
  test("Registrar envío pasa a «Enviado» con fecha y número", async () => {
    const user = userEvent.setup();
    const sent = claimFixture({
      status: "submitted",
      submittedOn: "2026-01-12",
      trackingNumber: "RE-9",
    });
    jest.mocked(claims.updateClaim).mockReturnValue(async () => ({
      claim: sent,
    }));
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", { name: "Registrar envío" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar envío",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar envío" }),
    );
    expect(
      within(dialog).getByText(/Indique la fecha en que presentó/),
    ).toBeInTheDocument();
    const date = within(dialog).getByLabelText("Fecha de presentación");
    await user.type(date, "01012026");
    // El calendario no acepta fechas anteriores a la atención: el campo queda vacío.
    expect(date).toHaveValue("01/01/2026");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar envío" }),
    );
    expect(
      within(dialog).getByText(/Indique la fecha en que presentó/),
    ).toBeInTheDocument();
    await user.clear(date);
    await user.type(date, "12012026");
    await user.type(
      within(dialog).getByLabelText("Número de seguimiento"),
      "RE-9",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar envío" }),
    );
    await waitFor(() =>
      expect(claims.updateClaim).toHaveBeenCalledWith("claim-1", {
        status: "submitted",
        submittedOn: "2026-01-12",
        externalReference: "RE-9",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Envío registrado.")).toBeInTheDocument();
  });

  test("Actualizar seguimiento ofrece solo destinos válidos y exige monto al aprobar", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.getClaim).mockResolvedValue({
      claim: claimFixture({
        status: "submitted",
        trackingNumber: "RE-1",
        submittedOn: "2026-01-12",
      }),
    });
    jest.mocked(claims.updateClaim).mockReturnValue(async () => ({
      claim: claimFixture({ status: "approved" }),
    }));
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", { name: "Actualizar seguimiento" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Actualizar seguimiento",
    });
    const select = within(dialog).getByLabelText("Estado observado");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Mantener estado actual (Enviado)",
      "En revisión",
      "Documentos pendientes",
      "Aprobado",
      "Rechazado",
      "Cerrado",
    ]);
    await user.selectOptions(select, "approved");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar seguimiento" }),
    );
    expect(
      within(dialog).getByText("Ingrese el monto aprobado, mayor que cero."),
    ).toBeInTheDocument();
    const amount = within(dialog).getByLabelText("Monto aprobado");
    await user.type(amount, "40000");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar seguimiento" }),
    );
    expect(
      within(dialog).getByText(/no puede superar lo solicitado/),
    ).toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, "36000");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar seguimiento" }),
    );
    await waitFor(() =>
      expect(claims.updateClaim).toHaveBeenCalledWith("claim-1", {
        status: "approved",
        amountApproved: "36000.00",
      }),
    );
  });

  test("Registrar pago recibido valida contra el saldo y registra un pago parcial", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.recordReceipt).mockReturnValue(async () => ({
      claim: claimFixture({
        id: "claim-approved",
        status: "partially_paid",
        amountApproved: "36000.00",
        amountReceived: "10000.00",
        finance: finance({
          amountApproved: "36000.00",
          amountReceived: "10000.00",
          approvedPending: "26000.00",
          recoveredPercent: 22.2,
        }),
      }),
    }));
    await renderFull("/asegurado/reembolsos?reembolso=claim-approved");
    await user.click(
      await screen.findByRole("button", { name: "Registrar pago recibido" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Registrar pago recibido",
    });
    expect(within(dialog).getByText(/36\s?000,00/)).toBeInTheDocument();
    const amount = within(dialog).getByLabelText("Monto recibido");
    await user.type(amount, "40000");
    const received = within(dialog).getByLabelText("Fecha de recepción");
    await user.clear(received);
    await user.type(received, "01022026");
    await user.click(
      within(dialog).getByRole("button", { name: "Registrar pago" }),
    );
    expect(
      within(dialog).getByText(
        /no puede superar el monto aprobado pendiente de pago/,
      ),
    ).toBeInTheDocument();
    expect(claims.recordReceipt).not.toHaveBeenCalled();
    await user.clear(amount);
    await user.type(amount, "10000");
    await user.click(
      within(dialog).getByRole("button", { name: "Registrar pago" }),
    );
    await waitFor(() =>
      expect(claims.recordReceipt).toHaveBeenCalledWith("claim-approved", {
        amount: "10000.00",
        receivedOn: "2026-02-01",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Pago recibido registrado.")).toBeInTheDocument();
  });

  test("un pago repetido (409) muestra un mensaje claro", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.recordReceipt).mockReturnValue(async () => {
      throw new ApiError("http", "x", {
        status: 409,
        code: "DUPLICATE_RECEIPT",
      });
    });
    await renderFull("/asegurado/reembolsos?reembolso=claim-approved");
    await user.click(
      await screen.findByRole("button", { name: "Registrar pago recibido" }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Monto recibido"), "1000");
    await user.type(
      within(dialog).getByLabelText("Fecha de recepción"),
      "01022026",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Registrar pago" }),
    );
    expect(
      await within(dialog).findByText(/ya se registró hace unos segundos/),
    ).toBeInTheDocument();
  });

  test("sin monto aprobado no hay pagos y se explica la razón", async () => {
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    expect(
      await screen.findByRole("button", { name: "Registrar pago recibido" }),
    ).toBeDisabled();
    expect(
      screen.getByText(/cuando indique el monto aprobado/),
    ).toBeInTheDocument();
  });

  test("un trámite cerrado no muestra saldo pendiente de pago", async () => {
    jest.mocked(claims.getClaim).mockResolvedValue({
      claim: { ...approvedClaim, status: "closed" },
    });
    await renderFull("/asegurado/reembolsos?reembolso=claim-approved");
    expect(
      await screen.findByText("Sin saldo: trámite cerrado"),
    ).toBeInTheDocument();
  });

  test("un reembolso pagado deshabilita pagos y cambios", async () => {
    await renderFull("/asegurado/reembolsos?reembolso=claim-paid");
    expect(
      await screen.findByRole("button", { name: "Registrar pago recibido" }),
    ).toBeDisabled();
    // Un reembolso pagado todavía se puede cerrar o corregir; no admite más pagos ni envíos.
    expect(
      screen.getByRole("button", { name: "Actualizar seguimiento" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Registrar envío" }),
    ).toBeDisabled();
  });
});

describe("correo de reembolso", () => {
  test("con destinatario oficial arma el mailto, avisa que no se envía y no cambia el estado", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.getClaimEmailDraft).mockResolvedValue(
      emailDraft({
        recipient: {
          name: "Reembolsos",
          role: "Reembolsos",
          email: "reembolsos@aseguradora.test",
        },
        subject: "Asunto de prueba",
        body: "Hola & adiós",
      }),
    );
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", {
        name: "Preparar correo de reembolso",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Preparar correo de reembolso",
    });
    expect(
      await within(dialog).findByText(
        /Abrir el correo no significa que la solicitud fue enviada/,
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Adjunte usted el PDF/),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Destinatario")).toHaveValue(
      "reembolsos@aseguradora.test",
    );
    expect(
      within(dialog).getByRole("link", { name: "Abrir correo electrónico" }),
    ).toHaveAttribute(
      "href",
      `mailto:reembolsos@aseguradora.test?subject=${encodeURIComponent("Asunto de prueba")}&body=${encodeURIComponent("Hola & adiós")}`,
    );
    expect(
      await within(dialog).findByText(/Aún no hay expediente consolidado/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", {
        name: "Descargar expediente consolidado",
      }),
    ).toBeDisabled();
    expect(claims.updateClaim).not.toHaveBeenCalled();
  });

  test("recorta el cuerpo largo del mailto y lo avisa", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.getClaimEmailDraft).mockResolvedValue(
      emailDraft({
        recipient: {
          name: "R",
          role: "Reembolsos",
          email: "r@aseguradora.test",
        },
        body: "a".repeat(2500),
      }),
    );
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", {
        name: "Preparar correo de reembolso",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    const link = await within(dialog).findByRole("link", {
      name: "Abrir correo electrónico",
    });
    expect(link.getAttribute("href")?.split("&body=")[1]).toHaveLength(1800);
    expect(within(dialog).getByText(/se recortará/)).toBeInTheDocument();
  });

  test("sin destinatario oficial no inventa dirección y deja usar el correo de un contacto", async () => {
    const user = userEvent.setup();
    jest.mocked(claims.getClaimEmailDraft).mockResolvedValue(
      emailDraft({
        contacts: [
          {
            name: "Mesa de ayuda",
            role: "Servicio al cliente",
            email: "ayuda@aseguradora.test",
            phone: "2222-0000",
          },
          { name: "Sin correo", role: "Teléfono", email: null },
        ],
      }),
    );
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", {
        name: "Preparar correo de reembolso",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText(
        /aún no tiene registrado un contacto oficial de reembolsos/,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Destinatario")).toHaveValue("");
    expect(
      within(dialog).getByRole("button", { name: "Abrir correo electrónico" }),
    ).toBeDisabled();
    await user.click(
      within(dialog).getByRole("button", { name: "Usar este correo" }),
    );
    expect(within(dialog).getByLabelText("Destinatario")).toHaveValue(
      "ayuda@aseguradora.test",
    );
    expect(
      within(dialog).getByRole("link", { name: "Abrir correo electrónico" }),
    ).toBeInTheDocument();
  });

  test("Escape cierra el modal", async () => {
    const user = userEvent.setup();
    await renderFull("/asegurado/reembolsos?reembolso=claim-1");
    await user.click(
      await screen.findByRole("button", {
        name: "Preparar correo de reembolso",
      }),
    );
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Mis documentos con ?reembolso", () => {
  test("muestra el panel con el expediente y el enlace de regreso", async () => {
    render(
      <MemoryRouter
        initialEntries={["/asegurado/documentos?reembolso=claim-paid"]}
      >
        <DocumentsPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        /Documentación del reembolso Psicología · RE-2026-0001/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Editor documental de claim-paid"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Volver al reembolso" }),
    ).toHaveAttribute("href", "/asegurado/reembolsos?reembolso=claim-paid");
    expect(
      screen.getByRole("heading", { name: "Mis documentos" }),
    ).toBeInTheDocument();
  });

  test("un reembolso inexistente o ajeno muestra un aviso y no rompe la página", async () => {
    jest
      .mocked(claims.getClaim)
      .mockRejectedValue(new ApiError("http", "x", { status: 404 }));
    render(
      <MemoryRouter initialEntries={["/asegurado/documentos?reembolso=otro"]}>
        <DocumentsPage />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/No encontramos ese reembolso entre los suyos/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Editor documental/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Mis documentos" }),
    ).toBeInTheDocument();
  });

  test("sin el parámetro no muestra el panel", async () => {
    render(
      <MemoryRouter initialEntries={["/asegurado/documentos"]}>
        <DocumentsPage />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Mis documentos" });
    expect(screen.queryByText(/Documentación del reembolso/)).toBeNull();
  });
});

describe("seguridad del correo", () => {
  test("buildMailto rechaza direcciones que inyectan parámetros y limita el cuerpo ya codificado", () => {
    expect(isSafeEmail("a@b.co?bcc=x@evil.com")).toBe(false);
    expect(isSafeEmail("a@b.co,x@evil.com")).toBe(false);
    expect(isSafeEmail("reembolsos@aseguradora.example.test")).toBe(true);
    const url = buildMailto("a@b.co", "Asunto", "ñ\n".repeat(900));
    expect(url.split("&body=")[1].length).toBeLessThanOrEqual(1800);
    expect(url.startsWith("mailto:a@b.co?subject=")).toBe(true);
  });
});
