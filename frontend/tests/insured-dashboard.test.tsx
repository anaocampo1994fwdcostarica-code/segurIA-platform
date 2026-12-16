import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { AuthContext } from "../src/auth/useAuth";
import {
  CLAIM_GROUPS,
  filterFromParam,
} from "../src/components/claims/claimGroups";
import { buildTrend, lastMonths } from "../src/components/dashboard/trendData";
import InsuredDashboardPage from "../src/pages/private/InsuredDashboardPage";
import { getInsuredDashboard } from "../src/services/dashboardService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/dashboardService", () => ({
  getInsuredDashboard: jest.fn(),
}));
// El dibujo (SVG) se comprueba en navegador; aquí importan las series pedidas.
jest.mock("../src/components/dashboard/TrendChart", () => ({
  __esModule: true,
  default: (props: { currency: string; showOutOfPocket: boolean }) => (
    <div data-testid="chart">
      {`${props.currency} ${props.showOutOfPocket}`}
    </div>
  ),
}));

const dashboardMock = jest.mocked(getInsuredDashboard);
type Dashboard = Awaited<ReturnType<typeof getInsuredDashboard>>["dashboard"];

const now = new Date();
const [previousMonth, currentMonth] = lastMonths(2, now) as [string, string];
const spendRow = (month: string, extra: object = {}) => ({
  month,
  currency: "CRC" as const,
  count: 1,
  providerPaid: "100000.00",
  requestedOnly: "0.00",
  withoutProviderAmount: 0,
  outOfPocket: null,
  ...extra,
});

function sample(overrides: Partial<Dashboard> = {}) {
  return {
    dashboard: {
      policies: {
        total: 3,
        active: 2,
        activeList: [
          {
            id: "p1",
            policyType: "medical",
            insurerName: "Aseguradora Sintética",
            productName: "Plan de prueba",
            policyNumberMasked: "••••1234",
            startDate: "2026-01-01",
            endDate: "2026-12-31",
            renewalDate: null,
          },
          {
            id: "p2",
            policyType: "medical",
            insurerName: null,
            productName: null,
            policyNumberMasked: "Sin confirmar",
            startDate: null,
            endDate: null,
            renewalDate: null,
          },
        ],
      },
      library: { total: 4 },
      claimsOverview: {
        total: 6,
        byStatus: { draft: 3, ready_to_send: 2, partially_paid: 1 },
      },
      claims: {
        recent: [
          {
            id: "claim-1",
            careLabel: "Consulta general",
            status: "partially_paid",
            trackingNumber: null,
            eventDate: "2026-11-04",
            amountRequested: "100000.00",
            amountReceived: "60000.00",
            currency: "CRC",
          },
        ],
      },
      finance: {
        currencies: [],
        claimSpend: [
          {
            currency: "CRC",
            providerPaid: "400000.00",
            requestedOnly: "265000.00",
            medicalSpend: "665000.00",
            approvedPending: "40000.00",
            approvedWithoutAmount: 0,
            withoutProviderAmount: 1,
          },
        ],
        claimSpendMonthly: [spendRow(currentMonth)],
        monthly: [
          {
            month: currentMonth,
            currency: "CRC",
            expenses: "0.00",
            reimbursementsReceived: "60000.00",
            categories: {},
          },
        ],
      },
      ...overrides,
    } as unknown as Dashboard,
  };
}

function Location() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderDashboard() {
  const value = {
    user: { id: "u1", fullName: "Persona Sintética", role: "insured" },
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <MemoryRouter>
        <InsuredDashboardPage />
        <Location />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const kpi = (name: string) =>
  within(screen.getByRole("heading", { level: 2, name }).closest("li")!);
const panel = (name: string) =>
  within(
    screen
      .getByRole("heading", { level: 2, name })
      .closest<HTMLElement>(".ds-card")!,
  );

beforeEach(() => dashboardMock.mockReset());

test("«Ver mis pólizas» y «Ver todas» llevan a la lista de pólizas, no solo al formulario de análisis", async () => {
  dashboardMock.mockResolvedValue(sample());
  renderDashboard();
  expect(
    await screen.findByRole("link", { name: /Ver mis pólizas/ }),
  ).toHaveAttribute("href", "/asegurado/polizas#mis-polizas");
  expect(screen.getByRole("link", { name: /Ver todas/ })).toHaveAttribute(
    "href",
    "/asegurado/polizas#mis-polizas",
  );
});

test("muestra bienvenida, indicadores y enlaces con una sola consulta", async () => {
  dashboardMock.mockResolvedValue(sample());
  renderDashboard();
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "¡Bienvenida, Persona Sintética!",
    }),
  ).toBeInTheDocument();
  expect(kpi("Pólizas activas").getByText("2")).toBeInTheDocument();
  expect(
    kpi("Pólizas activas").getByText("4 documentos guardados"),
  ).toBeInTheDocument();
  expect(
    kpi("Gastos médicos registrados").getByText(/400\s000,00/),
  ).toBeInTheDocument();
  expect(
    kpi("Gastos médicos registrados").getByText(/falta lo pagado/),
  ).toBeInTheDocument();
  // Sin movimientos personales el recibido es un cero conocido.
  expect(kpi("Reembolsos recibidos").getByText(/₡0,00/)).toBeInTheDocument();
  expect(
    kpi("Aprobado pendiente de pago").getByRole("link", {
      name: /Consultar pendientes/,
    }),
  ).toHaveAttribute(
    "href",
    "/asegurado/reembolsos?estado=aprobados-pendientes",
  );
  expect(
    kpi("Aprobado pendiente de pago").getByText(
      /= aprobado − recibido, en trámites aprobados/,
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Consultar ahora/ })).toHaveAttribute(
    "href",
    "/asegurado/copilot",
  );
  expect(dashboardMock).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("button", {
      name: "Cómo se calcula el aprobado pendiente de pago",
    }),
  ).toHaveAttribute("aria-describedby", "approved-pending-help");
});

test("la leyenda suma el total y cada categoría abre su filtro", async () => {
  const user = userEvent.setup();
  dashboardMock.mockResolvedValue(sample());
  renderDashboard();
  await screen.findByRole("heading", { name: "Estado de mis reembolsos" });
  const status = panel("Estado de mis reembolsos");
  for (const [label, count] of [
    ["Pendientes de presentar", "5"],
    ["En trámite", "0"],
    ["Aprobados pendientes de pago", "1"],
    ["Pagados", "0"],
  ])
    expect(
      status.getByRole("link", { name: new RegExp(label!) }),
    ).toHaveTextContent(count!);
  expect(status.queryByText("Rechazados")).not.toBeInTheDocument();
  expect(status.getByText(/1 con pago parcial/)).toBeInTheDocument();
  expect(status.getByText(/no los ha confirmado/)).toBeInTheDocument();
  await user.click(status.getByRole("link", { name: /En trámite/ }));
  expect(screen.getByTestId("location")).toHaveTextContent(
    "/asegurado/reembolsos?estado=en-tramite",
  );
});

test("pólizas y reembolsos recientes enlazan a su detalle sin inventar datos", async () => {
  dashboardMock.mockResolvedValue(sample());
  renderDashboard();
  await screen.findByRole("heading", { name: "Mis pólizas activas" });
  const policies = panel("Mis pólizas activas");
  expect(
    policies.getByRole("link", { name: /Plan de prueba/ }),
  ).toHaveAttribute("href", "/asegurado/polizas/p1");
  expect(policies.getByText("Número sin confirmar")).toBeInTheDocument();
  expect(policies.getByText("Vigencia sin registrar")).toBeInTheDocument();
  expect(
    panel("Reembolsos recientes").getByRole("link", {
      name: "Consulta general",
    }),
  ).toHaveAttribute("href", "/asegurado/reembolsos?reembolso=claim-1");
});

test("el gráfico avisa de un solo mes, sin bolsillo, y cambia con el período", async () => {
  const user = userEvent.setup();
  dashboardMock.mockResolvedValue(sample());
  renderDashboard();
  expect(await screen.findByTestId("chart")).toHaveTextContent("CRC false");
  expect(screen.getByText(/Solo hay registros de/)).toBeInTheDocument();
  expect(screen.getByText(/Sin gasto de bolsillo/)).toBeInTheDocument();
  expect(screen.getAllByRole("row")).toHaveLength(6 + 1 + 2);
  await user.selectOptions(screen.getByLabelText("Período"), "12");
  expect(
    within(screen.getByRole("table", { name: /12 meses/ })).getAllByRole("row"),
  ).toHaveLength(13);
});

test("separa CRC y USD y muestra el bolsillo solo cuando se conoce", async () => {
  const user = userEvent.setup();
  const base = sample().dashboard.finance;
  dashboardMock.mockResolvedValue(
    sample({
      finance: {
        ...base,
        claimSpendMonthly: [
          spendRow(previousMonth, { outOfPocket: "25000.00" }),
          spendRow(currentMonth, {
            currency: "USD",
            providerPaid: "0.00",
            requestedOnly: "30.00",
            withoutProviderAmount: 1,
          }),
        ],
      },
    }),
  );
  renderDashboard();
  expect(await screen.findByTestId("chart")).toHaveTextContent("CRC true");
  await user.selectOptions(screen.getByLabelText("Moneda"), "USD");
  expect(screen.getByText(/Hay solicitudes registradas/)).toBeInTheDocument();
  expect(
    kpi("Gastos médicos registrados").getByText(/falta lo pagado/),
  ).toBeInTheDocument();
});

test("con un backend sin actualizar dice «No disponible» en vez de ceros", async () => {
  dashboardMock.mockResolvedValue(
    sample({
      policies: { total: 1, active: 1 } as never,
      claims: {} as never,
      claimsOverview: undefined,
      library: undefined,
      finance: { currencies: [], monthly: [] } as never,
    }),
  );
  renderDashboard();
  await screen.findByRole("list", { name: "Indicadores principales" });
  for (const name of [
    "Gastos médicos registrados",
    "Reembolsos recibidos",
    "Aprobado pendiente de pago",
  ])
    expect(kpi(name).getByText("No disponible")).toBeInTheDocument();
  expect(screen.getAllByText(/^No disponible:/)).toHaveLength(4);
});

test("con cuenta vacía muestra ceros conocidos y estados vacíos", async () => {
  dashboardMock.mockResolvedValue(
    sample({
      policies: { total: 0, active: 0, activeList: [] } as never,
      claims: { recent: [] } as never,
      claimsOverview: { total: 0, byStatus: {} },
      finance: {
        currencies: [],
        monthly: [],
        claimSpend: [],
        claimSpendMonthly: [],
      } as never,
    }),
  );
  renderDashboard();
  await screen.findByRole("list", { name: "Indicadores principales" });
  expect(
    kpi("Gastos médicos registrados").getByText(/₡0,00/),
  ).toBeInTheDocument();
  expect(screen.getByText(/Todavía no hay datos para/)).toBeInTheDocument();
  expect(screen.getByText(/Todavía no tiene trámites/)).toBeInTheDocument();
  expect(screen.getByText(/No tiene pólizas activas/)).toBeInTheDocument();
  expect(screen.getByText(/Aún no tiene reembolsos/)).toBeInTheDocument();
});

test("si la consulta falla ofrece reintentar", async () => {
  dashboardMock.mockRejectedValue(new Error("x"));
  renderDashboard();
  expect(await screen.findByRole("button")).toHaveTextContent(/Reintentar/i);
  expect(
    screen.getByRole("heading", { name: "Mi resumen" }),
  ).toBeInTheDocument();
});

test("buildTrend no rellena meses sin registros", () => {
  const trend = buildTrend(
    {
      claimSpendMonthly: [spendRow("2026-10"), spendRow("2025-01")],
      monthly: [
        {
          month: "2026-12",
          currency: "CRC",
          expenses: "0.00",
          reimbursementsReceived: "5.00",
          categories: {},
        },
      ],
    },
    "CRC",
    3,
    new Date(2026, 11, 14),
  );
  expect(trend.points.map((point) => point.label)).toEqual([
    "Oct 26",
    "Nov 26",
    "Dic 26",
  ]);
  expect(trend.points[0]).toMatchObject({ received: "0.00" });
  expect(trend.points[1]).toMatchObject({
    providerPaid: null,
    received: null,
    outOfPocket: null,
  });
  expect(trend.points[2]).toMatchObject({
    providerPaid: null,
    received: "5.00",
  });
  expect(trend).toMatchObject({ monthsWithData: 2, monthsOutside: 1 });
});

test("buildTrend usa el último mes persistido para datos de demostración futuros", () => {
  const trend = buildTrend(
    { claimSpendMonthly: [spendRow("2027-06")], monthly: [] },
    "CRC",
    3,
    new Date(2026, 11, 14),
  );
  expect(trend.referenceMonth).toBe("2027-06");
  expect(trend.points.map((point) => point.label)).toEqual([
    "Abr 27",
    "May 27",
    "Jun 27",
  ]);
  expect(trend.monthsWithData).toBe(1);
});

test("los grupos cubren los once estados una sola vez", () => {
  const statuses = CLAIM_GROUPS.flatMap((group) => group.statuses);
  expect(new Set(statuses).size).toBe(11);
  expect(statuses).toHaveLength(11);
  expect(filterFromParam("aprobados-pendientes")).toBe(
    "group:approved_pending",
  );
  expect(filterFromParam("otra-cosa")).toBe("");
});
