// Mis reembolsos rediseñado: tabla, orden, paginación, filtros de periodo, panel lateral y franja
// de indicadores. Datos sintéticos definidos aquí; los servicios están simulados.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ClaimsPage from "../src/pages/private/ClaimsPage";
import ClaimsTable from "../src/components/claims/ClaimsTable";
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
  default: () => <div>Orientación simulada</div>,
}));
jest.mock("../src/components/claims/ClaimExpedient", () => ({
  __esModule: true,
  default: () => <div>Editor documental simulado</div>,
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
  id: "c-1",
  policyId: "p-1",
  policyType: "medical",
  claimType: "reimbursement",
  title: "Consulta sintética",
  description: null,
  status: "in_review",
  eventDate: "2026-02-10",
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
  submittedOn: "2026-02-12",
  trackingNumber: "RE-0002",
  finance: finance(),
  requirements: [],
  documents: [],
  receipts: [],
  history: [],
  createdAt: "2026-02-10T00:00:00Z",
  updatedAt: "2026-02-10T00:00:00Z",
  ...overrides,
});
const approved = claimFixture({
  id: "c-approved",
  status: "approved",
  trackingNumber: "RE-0003",
  submittedOn: "2026-03-01",
  careType: "physiotherapy",
  careLabel: "Fisioterapia",
  amountApproved: "30000.00",
  finance: finance({ amountApproved: "30000.00", approvedPending: "30000.00" }),
  history: [
    {
      id: "h-1",
      fromStatus: "in_review",
      toStatus: "approved",
      note: null,
      occurredAt: "2026-03-05T15:00:00Z",
    },
  ],
  documents: [
    {
      id: "doc-1",
      category: "invoice",
      filename: "factura-sintetica.pdf",
      sizeBytes: 1000,
      sha256: "x",
      createdAt: "2026-03-01T00:00:00Z",
    },
    {
      id: "doc-2",
      category: "other",
      filename: "orden-sintetica.pdf",
      sizeBytes: 1000,
      sha256: "y",
      createdAt: "2026-03-01T00:00:00Z",
    },
  ],
});
const draft = claimFixture({
  id: "c-draft",
  status: "draft",
  trackingNumber: null,
  submittedOn: null,
  eventDate: "2026-01-20",
  careType: "medication",
  careLabel: "Medicamentos",
});
const rejected = claimFixture({
  id: "c-rejected",
  status: "rejected",
  trackingNumber: "RE-0001",
  submittedOn: "2026-01-05",
  currency: "USD",
  amountRequested: "100.00",
});
const base = () => [claimFixture(), approved, draft, rejected];

const summary: claims.ClaimsSummary = {
  totalCount: 4,
  paidCount: 0,
  openCount: 3,
  byCurrency: [],
};
const renderPage = (path = "/asegurado/reembolsos") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/asegurado/reembolsos" element={<ClaimsPage />} />
        <Route
          path="/asegurado/documentos"
          element={<div>Mis documentos</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
const bodyRows = (table: HTMLElement) =>
  within(table).getAllByRole("row").slice(1);

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthorized.mockImplementation((action: (token: string) => unknown) =>
    action("synthetic-token"),
  );
  jest.mocked(claims.listOwnPolicies).mockResolvedValue({ policies: [] });
  jest.mocked(claims.getClaimsSummary).mockResolvedValue({ summary });
  jest.mocked(claims.listClaims).mockResolvedValue({ claims: base() });
  jest.mocked(claims.getClaim).mockImplementation(async (_token, id) => ({
    claim: base().find((item) => item.id === id) as claims.ClaimTracking,
  }));
  jest.mocked(claims.listClaimExpedient).mockResolvedValue({
    expedient: {
      insurer: { name: null, verification: "not_verified" },
      documents: [],
      versions: [],
    },
  });
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
});

describe("encabezado y franja de indicadores", () => {
  test("el botón principal dice «Registrar reembolso» y abre el formulario", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(
      screen.queryByRole("button", { name: /Solicitar|Nuevo reembolso/ }),
    ).toBeNull();
    await user.click(
      await screen.findByRole("button", { name: "Registrar reembolso" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Nuevo reembolso" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/SegurIA no tramita ni aprueba reembolsos/),
    ).toBeInTheDocument();
  });

  test("muestra los cinco indicadores en una sola franja con la fórmula visible", async () => {
    renderPage();
    const strip = await screen.findByRole("list", {
      name: "Indicadores de sus reembolsos",
    });
    expect(within(strip).getAllByRole("listitem")).toHaveLength(5);
    expect(within(strip).getByText("Total solicitado")).toBeInTheDocument();
    expect(
      within(strip).getByText(
        /Aprobado pendiente de pago = aprobado − recibido/,
      ),
    ).toBeInTheDocument();
    expect(await within(strip).findByText("0 de 4")).toBeInTheDocument();
  });
});

describe("tabla", () => {
  test("columnas, «₡ –» sin monto aprobado y estados con texto", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    for (const name of [
      "Solicitud",
      "Servicio",
      "Fecha",
      "Monto solicitado",
      "Monto aprobado",
      "Estado",
    ]) {
      expect(
        within(table).getByRole("columnheader", { name: new RegExp(name) }),
      ).toBeInTheDocument();
    }
    const rows = bodyRows(table);
    expect(rows).toHaveLength(4);
    const first = rows[0] as HTMLElement;
    expect(within(first).getByText("RE-0002")).toBeInTheDocument();
    expect(within(first).getByText("Psicología")).toBeInTheDocument();
    expect(within(first).getByText("12/02/2026")).toBeInTheDocument();
    expect(within(first).getByText("₡ –")).toBeInTheDocument();
    expect(within(first).getByText("En revisión")).toBeInTheDocument();
    const second = rows[1] as HTMLElement;
    expect(within(second).getByText("Aprobado")).toBeInTheDocument();
    expect(within(second).getByText(/30\s?000,00/)).toBeInTheDocument();
    const third = rows[2] as HTMLElement;
    expect(within(third).getByText("Pendiente de asignar")).toBeInTheDocument();
    // Sin fecha de presentación se usa la de la atención.
    expect(within(third).getByText("20/01/2026")).toBeInTheDocument();
    // En dólares el guion lleva su moneda.
    expect(
      within(rows[3] as HTMLElement).getByText("USD –"),
    ).toBeInTheDocument();
    expect(
      within(rows[3] as HTMLElement).getByText("Rechazado"),
    ).toBeInTheDocument();
  });

  test("ordena por Solicitud y por Fecha y alterna la dirección con aria-sort", async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole("table");
    const request = within(table).getByRole("columnheader", {
      name: /Solicitud/,
    });
    const date = within(table).getByRole("columnheader", { name: /Fecha/ });
    expect(request).toHaveAttribute("aria-sort", "none");
    const firstColumn = () =>
      bodyRows(table).map(
        (row) => within(row).getAllByRole("rowheader")[0]?.textContent,
      );

    await user.click(within(request).getByRole("button"));
    expect(request).toHaveAttribute("aria-sort", "ascending");
    expect(firstColumn()).toEqual([
      "RE-0001",
      "RE-0002",
      "RE-0003",
      "Pendiente de asignar",
    ]);
    await user.click(within(request).getByRole("button"));
    expect(request).toHaveAttribute("aria-sort", "descending");
    expect(firstColumn()).toEqual([
      "RE-0003",
      "RE-0002",
      "RE-0001",
      "Pendiente de asignar",
    ]);

    await user.click(within(date).getByRole("button"));
    expect(date).toHaveAttribute("aria-sort", "ascending");
    expect(request).toHaveAttribute("aria-sort", "none");
    expect(firstColumn()).toEqual([
      "RE-0001",
      "Pendiente de asignar",
      "RE-0002",
      "RE-0003",
    ]);
    await user.click(within(date).getByRole("button"));
    expect(date).toHaveAttribute("aria-sort", "descending");
    expect(firstColumn()[0]).toBe("RE-0003");
  });

  test("pagina de 10 en 10 con «Mostrando X de Y solicitudes»", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, index) =>
      claimFixture({
        id: `m-${index}`,
        trackingNumber: `RE-${String(index + 100)}`,
      }),
    );
    jest.mocked(claims.listClaims).mockResolvedValue({ claims: many });
    renderPage();
    const table = await screen.findByRole("table");
    expect(bodyRows(table)).toHaveLength(10);
    expect(screen.getByText("Mostrando 10 de 12 solicitudes")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Página anterior" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Página 1 de 2")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(bodyRows(table)).toHaveLength(2);
    expect(screen.getByText("Mostrando 2 de 12 solicitudes")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Página siguiente" }),
    ).toBeDisabled();
  });

  test("seleccionar por clic o por teclado resalta la fila y abre el panel", async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole("table");
    const open = (name: string) => within(table).getByRole("button", { name });

    await user.click(open("RE-0003"));
    const panel = await screen.findByRole("complementary", {
      name: "Detalle del reembolso",
    });
    expect(
      within(panel).getByRole("heading", { name: "RE-0003" }),
    ).toBeInTheDocument();
    expect(open("RE-0003")).toHaveAttribute("aria-current", "true");
    expect(open("RE-0003").closest("tr")).toHaveAttribute(
      "data-selected",
      "true",
    );
    expect(open("RE-0002").closest("tr")).not.toHaveAttribute("data-selected");

    open("RE-0002").focus();
    await user.keyboard("{Enter}");
    expect(
      await within(
        await screen.findByRole("complementary", {
          name: "Detalle del reembolso",
        }),
      ).findByRole("heading", { name: "RE-0002" }),
    ).toBeInTheDocument();
    expect(open("RE-0002").closest("tr")).toHaveAttribute(
      "data-selected",
      "true",
    );

    open("RE-0001").focus();
    await user.keyboard(" ");
    await waitFor(() =>
      expect(open("RE-0001").closest("tr")).toHaveAttribute(
        "data-selected",
        "true",
      ),
    );
  });
});

describe("filtros", () => {
  const FAKE_DATE_ONLY = [
    "setTimeout",
    "clearTimeout",
    "setInterval",
    "clearInterval",
    "setImmediate",
    "clearImmediate",
    "queueMicrotask",
    "nextTick",
    "performance",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "requestIdleCallback",
    "cancelIdleCallback",
  ] as const;
  afterEach(() => jest.useRealTimers());

  test.each([
    ["3m", "2026-09-15"],
    ["6m", "2026-06-15"],
    ["12m", "2025-12-15"],
  ])(
    "Periodo «%s» calcula Desde/Hasta hacia atrás desde hoy",
    async (period, from) => {
      jest.useFakeTimers({
        now: new Date(2026, 11, 15, 12),
        doNotFake: [...FAKE_DATE_ONLY],
      });
      const user = userEvent.setup();
      renderPage();
      await screen.findByRole("table");
      await user.selectOptions(screen.getByLabelText("Periodo"), period);
      await waitFor(() =>
        expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
          from,
          to: "2026-12-15",
        }),
      );
      // Volver a «Todo el tiempo» quita ambos límites.
      await user.selectOptions(screen.getByLabelText("Periodo"), "");
      await waitFor(() =>
        expect(claims.listClaims).toHaveBeenLastCalledWith(
          "synthetic-token",
          {},
        ),
      );
    },
  );

  test("«Rango personalizado» muestra Desde/Hasta y los envía tal cual", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");
    expect(screen.queryByLabelText("Desde")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Periodo"), "custom");
    await user.type(screen.getByLabelText("Desde"), "01012026");
    await user.type(screen.getByLabelText("Hasta"), "31012026");
    await waitFor(() =>
      expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
        from: "2026-01-01",
        to: "2026-01-31",
      }),
    );
  });

  test("Estado filtra por el estado elegido", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Estado"), "rejected");
    await waitFor(() =>
      expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
        status: "rejected",
      }),
    );
  });

  test("la búsqueda espera 300 ms antes de consultar", async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    renderPage();
    await screen.findByRole("table");
    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "psico");
    expect(
      jest.mocked(claims.listClaims).mock.calls.filter(([, f]) => f?.q),
    ).toHaveLength(0);
    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    await waitFor(() =>
      expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
        q: "psico",
      }),
    );
  });
});

describe("panel de detalle", () => {
  const openApproved = async () => {
    const user = userEvent.setup();
    renderPage("/asegurado/reembolsos?reembolso=c-approved");
    await screen.findByRole("heading", { name: "RE-0003" });
    const panel = screen.getByRole("complementary", {
      name: "Detalle del reembolso",
    });
    return { user, panel };
  };

  test("muestra número, estado, servicio, importes, fecha de aprobación y documentos", async () => {
    const { panel } = await openApproved();
    expect(within(panel).getByText("Aprobado")).toBeInTheDocument();
    expect(within(panel).getByText("Fisioterapia")).toBeInTheDocument();
    const value = (term: string) =>
      within(panel).getByText(term).nextElementSibling;
    expect(value("Fecha de solicitud")).toHaveTextContent("01/03/2026");
    expect(value("Monto solicitado")).toHaveTextContent(/36\s?000,00/);
    expect(value("Monto aprobado")).toHaveTextContent(/30\s?000,00/);
    expect(value("Monto por recibir")).toHaveTextContent(/30\s?000,00/);
    expect(value("Fecha de aprobación")).toHaveTextContent("05/03/2026");
    expect(
      within(panel).getByRole("heading", { name: /Documentos \(2\)/ }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText("factura-sintetica.pdf"),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: /Ver documentos del trámite/ }),
    ).toHaveAttribute("href", "/asegurado/documentos?reembolso=c-approved");
  });

  test("sin evento de aprobación no inventa la fecha ni el monto por recibir", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await within(await screen.findByRole("table")).findByRole("button", {
        name: "RE-0002",
      }),
    );
    const panel = await screen.findByRole("complementary", {
      name: "Detalle del reembolso",
    });
    await within(panel).findByRole("heading", { name: "RE-0002" });
    expect(within(panel).queryByText("Fecha de aprobación")).toBeNull();
    expect(
      within(panel).getByText("Monto por recibir").nextElementSibling,
    ).toHaveTextContent("₡ –");
    expect(
      within(panel).getByText("Este reembolso aún no tiene documentos."),
    ).toBeInTheDocument();
  });

  test("descarga un documento con el servicio de documentos", async () => {
    const createObjectURL = jest.fn(() => "blob:sintetico");
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    jest
      .mocked(insurance.downloadDocument)
      .mockResolvedValue(new Blob(["pdf"]));
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const { user, panel } = await openApproved();
    await user.click(
      within(panel).getByRole("button", {
        name: "Descargar factura-sintetica.pdf",
      }),
    );
    await waitFor(() =>
      expect(insurance.downloadDocument).toHaveBeenCalledWith(
        "doc-1",
        "synthetic-token",
      ),
    );
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });

  test("se cierra con la X y con Escape", async () => {
    const { user, panel } = await openApproved();
    await user.click(
      within(panel).getByRole("button", { name: "Cerrar detalle" }),
    );
    expect(
      screen.queryByRole("complementary", { name: "Detalle del reembolso" }),
    ).toBeNull();

    await user.click(
      within(await screen.findByRole("table")).getByRole("button", {
        name: "RE-0003",
      }),
    );
    const reopened = await screen.findByRole("complementary", {
      name: "Detalle del reembolso",
    });
    await within(reopened).findByRole("heading", { name: "RE-0003" });
    // En pantallas angostas (sin matchMedia) el foco entra al panel al abrirlo.
    await waitFor(() => expect(reopened).toHaveFocus());
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("complementary", { name: "Detalle del reembolso" }),
    ).toBeNull();
    // El foco vuelve al botón de la fila que lo abrió.
    await waitFor(() =>
      expect(
        within(screen.getByRole("table")).getByRole("button", {
          name: "RE-0003",
        }),
      ).toHaveFocus(),
    );
  });

  test("«Ver trámite completo» abre el detalle con sus acciones y «Volver a la lista» regresa al panel", async () => {
    const { user, panel } = await openApproved();
    await user.click(
      within(panel).getByRole("button", { name: "Ver trámite completo" }),
    );
    expect(
      await screen.findByRole("button", { name: "Registrar envío" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Actualizar seguimiento" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Volver a la lista/ }));
    expect(
      await screen.findByRole("complementary", {
        name: "Detalle del reembolso",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});

describe("correcciones de la revisión", () => {
  const many = Array.from({ length: 12 }, (_, index) =>
    claimFixture({
      id: `m-${index}`,
      trackingNumber: `RE-${String(index + 100)}`,
    }),
  );
  const table = (items: claims.ClaimTracking[], key: string, selected = "") => (
    <MemoryRouter>
      <ClaimsTable
        items={items}
        selectedId={selected || null}
        onSelect={() => undefined}
        resetKey={key}
      />
    </MemoryRouter>
  );

  test("una recarga con los mismos filtros conserva la página; otro filtro vuelve a la 1", async () => {
    const user = userEvent.setup();
    const view = render(table(many, "a"));
    await user.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(screen.getByText("Mostrando 2 de 12 solicitudes")).toBeVisible();
    // Mismos filtros, datos nuevos (p. ej. tras registrar un pago): sigue en la 2.
    view.rerender(table([...many], "a"));
    expect(screen.getByText("Mostrando 2 de 12 solicitudes")).toBeVisible();
    view.rerender(table([...many], "b"));
    expect(screen.getByText("Mostrando 10 de 12 solicitudes")).toBeVisible();
  });

  test("avisa si el seleccionado está en otra página y lo conserva al ordenar", async () => {
    const user = userEvent.setup();
    render(table(many, "a", "m-11"));
    expect(
      screen.getByText("El reembolso seleccionado está en la página 2."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(
      screen.queryByText(/El reembolso seleccionado está en la página/),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "RE-111" }).closest("tr"),
    ).toHaveAttribute("data-selected", "true");
  });

  test("«Aprobado» consulta status=approved (el servidor incluye los parciales)", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Estado"), "approved");
    await waitFor(() =>
      expect(claims.listClaims).toHaveBeenLastCalledWith("synthetic-token", {
        status: "approved",
      }),
    );
  });

  test("si el seleccionado ya no está en la lista filtrada, se cierra el panel", async () => {
    const user = userEvent.setup();
    renderPage("/asegurado/reembolsos?reembolso=c-approved");
    await screen.findByRole("heading", { name: "RE-0003" });
    jest.mocked(claims.listClaims).mockResolvedValue({ claims: [rejected] });
    await user.selectOptions(screen.getByLabelText("Estado"), "rejected");
    await waitFor(() =>
      expect(
        screen.queryByRole("complementary", { name: "Detalle del reembolso" }),
      ).toBeNull(),
    );
    expect(
      within(screen.getByRole("table")).getByText("RE-0001"),
    ).toBeInTheDocument();
  });

  test("la fecha de aprobación solo aparece si el estado actual es de aprobación", async () => {
    jest.mocked(claims.getClaim).mockResolvedValue({
      claim: { ...approved, status: "in_review" },
    });
    renderPage("/asegurado/reembolsos?reembolso=c-approved");
    await screen.findByRole("heading", { name: "RE-0003" });
    const panel = screen.getByRole("complementary", {
      name: "Detalle del reembolso",
    });
    expect(within(panel).queryByText("Fecha de aprobación")).toBeNull();
  });
});
