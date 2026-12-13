import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../src/auth/useAuth";
import AssistancePage from "../src/pages/private/AssistancePage";
import * as catalogService from "../src/services/catalogService";
import BusinessDashboardPage from "../src/pages/private/BusinessDashboardPage";
import InsuredDashboardPage from "../src/pages/private/InsuredDashboardPage";
import PlatformAdminPage from "../src/pages/private/PlatformAdminPage";
import {
  createProvider,
  createProviderContact,
  getAssistance,
  getProviders,
  listManagedProviders,
  updateProvider,
  updateProviderContact,
} from "../src/services/assistanceService";
import { getBusinessDashboard } from "../src/services/businessService";
import { getInsuredDashboard } from "../src/services/dashboardService";
import {
  getFinanceSummary,
  listExpenses,
} from "../src/services/financeService";
import { listClaims } from "../src/services/claimsService";
import {
  getFinanceInsights,
  requestFinanceInsights,
} from "../src/services/insightsService";
import {
  assignUserAccess,
  createOrganization,
  findUser,
  getPlatformOverview,
  listOrganizations,
  listPrivacyRequests,
  updateOrganization,
  updatePrivacyRequest,
} from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/dashboardService", () => ({
  getInsuredDashboard: jest.fn(),
}));
jest.mock("../src/services/financeService", () => ({
  getFinanceSummary: jest.fn(),
  listExpenses: jest.fn(),
}));
jest.mock("../src/services/claimsService", () => ({ listClaims: jest.fn() }));
jest.mock("../src/services/insightsService", () => ({
  getFinanceInsights: jest.fn(),
  requestFinanceInsights: jest.fn(),
}));
jest.mock("../src/services/assistanceService", () => ({
  getAssistance: jest.fn(),
  getProviders: jest.fn(),
  listManagedProviders: jest.fn(),
  createProvider: jest.fn(),
  createProviderContact: jest.fn(),
  updateProvider: jest.fn(),
  updateProviderContact: jest.fn(),
}));
jest.mock("../src/services/businessService", () => ({
  getBusinessDashboard: jest.fn(),
}));
jest.mock("../src/services/platformService", () => ({
  getPlatformOverview: jest.fn(),
  listOrganizations: jest.fn(),
  listPrivacyRequests: jest.fn(),
  createOrganization: jest.fn(),
  findUser: jest.fn(),
  assignUserAccess: jest.fn(),
  listPrivacyRequests: jest.fn(),
  updatePrivacyRequest: jest.fn(),
  updateOrganization: jest.fn(),
  listIntegrations: jest.fn(async () => ({ integrations: [] })),
  listIntegrationEvents: jest.fn(async () => ({
    items: [],
    page: 1,
    pageSize: 20,
    total: 0,
  })),
  listAuditLogs: jest.fn(async () => ({
    items: [],
    page: 1,
    pageSize: 20,
    total: 0,
  })),
  listAutomationRuns: jest.fn(async () => ({
    items: [],
    page: 1,
    pageSize: 10,
    total: 0,
    emailDelivery: {
      pending: 0,
      accepted: 0,
      delivered: 0,
      failed: 0,
      disabled: 0,
      simulated: 0,
    },
  })),
}));

const dashboardMock = jest.mocked(getInsuredDashboard);
const financeSummaryMock = jest.mocked(getFinanceSummary);
const expensesMock = jest.mocked(listExpenses);
const claimsMock = jest.mocked(listClaims);
const financeInsightsMock = jest.mocked(getFinanceInsights);
const requestFinanceInsightsMock = jest.mocked(requestFinanceInsights);
const assistanceMock = jest.mocked(getAssistance);
const providersMock = jest.mocked(getProviders);
const managedProvidersMock = jest.mocked(listManagedProviders);
const createProviderMock = jest.mocked(createProvider);
const createContactMock = jest.mocked(createProviderContact);
const updateProviderMock = jest.mocked(updateProvider);
const updateContactMock = jest.mocked(updateProviderContact);
const businessMock = jest.mocked(getBusinessDashboard);
const platformMock = jest.mocked(getPlatformOverview);
const organizationsMock = jest.mocked(listOrganizations);
const requestsMock = jest.mocked(listPrivacyRequests);
const createOrganizationMock = jest.mocked(createOrganization);
const findUserMock = jest.mocked(findUser);
const assignUserMock = jest.mocked(assignUserAccess);
const updateOrganizationMock = jest.mocked(updateOrganization);
const updateRequestMock = jest.mocked(updatePrivacyRequest);

function renderWithRole(
  role: "insured" | "insurer_manager" | "platform_admin",
  element: React.ReactNode,
  path = "/",
) {
  const value = {
    user: {
      id: "synthetic-user",
      fullName: "Persona Sintética",
      email: "persona@example.test",
      role,
      status: "active",
      organization:
        role === "insurer_manager"
          ? { id: "org-a", name: "Aseguradora Sintética", isActive: true }
          : null,
    },
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  financeSummaryMock.mockResolvedValue({
    summary: {
      from: null,
      to: null,
      policyId: null,
      currencies: [],
      monthly: [],
      methodology: "",
    },
  });
  expensesMock.mockResolvedValue({ expenses: [] });
  claimsMock.mockResolvedValue({ claims: [] });
  financeInsightsMock.mockResolvedValue({
    filters: {},
    insights: {
      kind: "financial",
      status: "not_started",
      reason: "NO_DATA",
      stale: false,
      generatedAt: null,
      mode: "none",
      canRequest: false,
      data: null,
    },
  });
});

type Dashboard = Awaited<ReturnType<typeof getInsuredDashboard>>["dashboard"];

const baseDashboard = (overrides: Partial<Dashboard> = {}) => ({
  dashboard: {
    generatedAt: "2026-12-07T12:00:00.000Z",
    policies: {
      total: 3,
      active: 2,
      pendingAnalysis: 1,
      missingRenewalDate: 0,
      upcomingRenewals: [
        {
          id: "p1",
          policyType: "auto",
          insurerName: null,
          renewalDate: "2026-12-20",
          daysRemaining: 13,
          status: "active",
        },
      ],
    },
    documents: { total: 99 },
    library: { total: 4 },
    claims: { total: 0, byStatus: {} },
    claimsOverview: { total: 0, byStatus: {} },
    finance: {
      from: null,
      to: null,
      policyId: null,
      currencies: [],
      monthly: [],
      methodology: "",
      claimSpend: [],
    },
    quickLinks: [{ label: "Asistencias", href: "/asegurado/asistencia" }],
    ai: { automaticRequests: false },
    ...overrides,
  } as unknown as Dashboard,
});

const card = (label: string) =>
  within(screen.getByText(label, { selector: "p" }).parentElement!);
const item = (scope: HTMLElement, label: string) =>
  within(within(scope).getByText(label, { selector: "dt" }).parentElement!);

test("M01 muestra solo los cuatro bloques con una única consulta", async () => {
  dashboardMock.mockResolvedValue(baseDashboard());
  renderWithRole("insured", <InsuredDashboardPage />);
  expect(
    screen.getByRole("heading", { name: "Mi resumen" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Bienvenida, Persona Sintética",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "Consulte un resumen de sus seguros, documentos, reembolsos y gastos.",
    ),
  ).toBeInTheDocument();
  expect(card("Pólizas activas").getByText("2")).toBeInTheDocument();
  expect(
    card("Pólizas activas").getByText("De 3 pólizas registradas"),
  ).toBeInTheDocument();
  expect(card("Mis documentos").getByText("4")).toBeInTheDocument();
  expect(card("Mis reembolsos").getByText("0")).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  expect(
    screen.getByText("Todavía no tiene trámites de reembolso registrados."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Todavía no hay gastos ni reembolsos registrados."),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("link")).toHaveLength(3);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(
    /Vencimiento|pendientes de revisión|Accesos rápidos|Observaciones|Notificaciones|preautorización/,
  );
  expect(dashboardMock).toHaveBeenCalledTimes(1);
  expect(dashboardMock).toHaveBeenCalledWith("synthetic-token");
  expect(financeSummaryMock).not.toHaveBeenCalled();
  expect(expensesMock).not.toHaveBeenCalled();
  expect(claimsMock).not.toHaveBeenCalled();
  expect(financeInsightsMock).not.toHaveBeenCalled();
  expect(requestFinanceInsightsMock).not.toHaveBeenCalled();
});

test("M01 agrupa los reembolsos para que sumen el total", async () => {
  dashboardMock.mockResolvedValue(
    baseDashboard({
      claimsOverview: {
        total: 13,
        byStatus: {
          draft: 1,
          ready_to_send: 1,
          submitted: 1,
          in_review: 1,
          information_required: 1,
          approved: 1,
          partially_approved: 1,
          partially_paid: 2,
          paid: 3,
          closed: 1,
        },
      },
    }),
  );
  renderWithRole("insured", <InsuredDashboardPage />);
  const block = (
    await screen.findByRole("heading", { name: "Resumen de mis reembolsos" })
  ).parentElement!;
  for (const [label, count] of [
    ["Pendientes de presentar", "2"],
    ["En trámite", "3"],
    ["Aprobados pendientes de pago", "4"],
    ["Pagados", "3"],
    ["Cerrados", "1"],
  ])
    expect(item(block, label!).getByText(count!)).toBeInTheDocument();
  expect(
    within(block).getByText("de ellos, 2 con pago parcial"),
  ).toBeInTheDocument();
  expect(within(block).queryByText("Rechazados")).not.toBeInTheDocument();
  expect(
    within(block).getByText(
      "Son estados que usted registró; la aseguradora no los ha confirmado.",
    ),
  ).toBeInTheDocument();
});

test("M01 separa CRC y USD y no suma los gastos personales", async () => {
  const base = baseDashboard().dashboard.finance;
  dashboardMock.mockResolvedValue(
    baseDashboard({
      finance: {
        ...base,
        currencies: [
          {
            currency: "USD",
            expenses: "12.34",
            reimbursementsReceived: "1.00",
          },
        ] as never,
        claimSpend: [
          {
            currency: "CRC",
            medicalSpend: "123456789012345.67",
            received: "0.00",
            approvedPending: "300.00",
            approvedTotal: "500.00",
            approvedWithoutAmount: 2,
            withoutProviderAmount: 1,
          },
        ],
      },
    }),
  );
  renderWithRole("insured", <InsuredDashboardPage />);
  const crc = await screen.findByRole("region", { name: "Colones (CRC)" });
  const usd = screen.getByRole("region", { name: "Dólares (USD)" });
  expect(
    item(crc, "Gastos médicos registrados").getByText(
      /₡123\s456\s789\s012\s345,67/,
    ),
  ).toBeInTheDocument();
  expect(
    item(crc, "Reembolsos aprobados registrados").getByText(/500,00/),
  ).toBeInTheDocument();
  expect(
    item(crc, "Reembolsos recibidos").getByText(/₡0,00/),
  ).toBeInTheDocument();
  expect(
    item(crc, "Aprobado pendiente de recibir").getByText(/300,00/),
  ).toBeInTheDocument();
  expect(crc).toHaveTextContent(
    "En 1 trámite(s) se usó el monto solicitado porque falta lo pagado al proveedor.",
  );
  expect(crc).toHaveTextContent(
    "2 trámite(s) aprobados no tienen monto aprobado anotado.",
  );
  expect(crc).not.toHaveTextContent("Mis finanzas");
  expect(
    item(usd, "Gastos médicos registrados").getByText(/^USD\s0,00$/),
  ).toBeInTheDocument();
  expect(usd).toHaveTextContent(
    /En Mis finanzas tiene además USD\s12,34 en gastos anotados; no se suman para no repetir\./,
  );
});

test("M01 no inventa ceros si el backend no entrega los campos nuevos", async () => {
  const base = baseDashboard().dashboard.finance;
  dashboardMock.mockResolvedValue(
    baseDashboard({
      library: undefined,
      claimsOverview: undefined,
      finance: {
        ...base,
        claimSpend: [
          { currency: "CRC", medicalSpend: "10.00", approvedPending: "0.00" },
        ],
      },
    }),
  );
  renderWithRole("insured", <InsuredDashboardPage />);
  const crc = await screen.findByRole("region", { name: "Colones (CRC)" });
  expect(card("Mis documentos").getByText("No disponible")).toBeInTheDocument();
  expect(card("Mis reembolsos").getByText("No disponible")).toBeInTheDocument();
  expect(
    screen.getByText(
      "No disponible: no pudimos obtener el estado de sus trámites.",
    ),
  ).toBeInTheDocument();
  expect(
    item(crc, "Reembolsos aprobados registrados").getByText("No disponible"),
  ).toBeInTheDocument();
});

test("M06 comunica 911 y ausencia de información verificada sin inventar proveedores", async () => {
  assistanceMock.mockResolvedValue({
    overview: {
      emergency: { country: "CR", number: "911", instruction: "Contacte 911" },
      policyTypes: [],
      policies: [],
      guides: [],
      providers: [],
      limitations: ["No garantiza coberturas."],
    },
  });
  providersMock.mockResolvedValue({ providers: [] });
  renderWithRole("insured", <AssistancePage />);
  expect(
    await screen.findByRole("heading", { name: "SegurIA Asistencia" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Emergencias en Costa Rica: 911/),
  ).toBeInTheDocument();
  expect(
    await screen.findByText(/No hay guías verificadas/),
  ).toBeInTheDocument();
});

test("M06 presenta fuentes, pólizas, contactos y filtros del directorio", async () => {
  const user = userEvent.setup();
  assistanceMock.mockResolvedValue({
    overview: {
      emergency: { country: "CR", number: "911", instruction: "Contacte 911" },
      policyTypes: [],
      policies: [
        {
          id: "policy-1",
          policyType: "medical",
          insurerName: "Aseguradora A",
          status: "active",
        },
        {
          id: "policy-2",
          policyType: "auto",
          insurerName: null,
          status: "active",
        },
      ],
      guides: [
        {
          id: "guide-1",
          title: "Guía con fuente",
          content: "Contenido sintético",
          articleType: "guide",
          policyType: "medical",
          source: {
            name: "Fuente A",
            publisher: "Editor A",
            referenceUrl: "https://example.test/a",
            verifiedAt: "2026-12-01",
          },
        },
        {
          id: "guide-2",
          title: "Guía sin fuente",
          content: "Contenido",
          articleType: "guide",
          policyType: "auto",
          source: null,
        },
      ],
      providers: [
        {
          id: "provider-institutional",
          organizationId: "org-a",
          dataOrigin: "institutional",
          name: "Proveedor institucional",
          category: "medical",
          specialty: "Consulta",
          services: ["Orientación"],
          location: "San José",
          serviceArea: "Costa Rica",
          visibility: "insured",
          status: "active",
          effectiveFrom: "2026-12-01",
          effectiveUntil: null,
          source: {
            name: "Fuente institucional",
            url: "https://example.test/provider",
            updatedAt: "2026-12-01",
            verifiedAt: "2026-12-02",
          },
          contacts: [
            {
              id: "contact-1",
              dataOrigin: "institutional",
              name: "Contacto sintético",
              role: "Asistencia",
              phone: "555-0100",
              email: "contacto@example.test",
              isActive: true,
              source: {
                name: "Fuente de contacto",
                url: "https://example.test/contact",
                updatedAt: "2026-12-01",
                verifiedAt: "2026-12-02",
              },
            },
          ],
        },
      ],
      limitations: [],
    },
  });
  providersMock.mockResolvedValue({
    providers: [
      {
        id: "provider-institutional",
        organizationId: "org-a",
        dataOrigin: "institutional",
        name: "Proveedor institucional",
        category: "medical",
        specialty: "Consulta",
        services: ["Orientación"],
        location: "San José",
        serviceArea: "Costa Rica",
        visibility: "insured",
        status: "active",
        effectiveFrom: "2026-12-01",
        effectiveUntil: null,
        source: {
          name: "Fuente institucional",
          url: null,
          updatedAt: "2026-12-01",
          verifiedAt: "2026-12-02",
        },
        contacts: [
          {
            id: "contact-1",
            dataOrigin: "institutional",
            name: "Contacto sintético",
            role: "Asistencia",
            phone: "555-0100",
            email: "contacto@example.test",
            isActive: true,
            source: {
              name: "Fuente contacto",
              url: "https://example.test/contact",
              updatedAt: "2026-12-01",
              verifiedAt: "2026-12-02",
            },
          },
        ],
      },
    ],
  });
  renderWithRole("insured", <AssistancePage />);
  expect(await screen.findByText(/Pólizas relacionadas/)).toHaveTextContent(
    "Aseguradora A",
  );
  await user.selectOptions(
    screen.getByLabelText("Filtrar guías por seguro"),
    "medical",
  );
  expect(screen.getByText(/Editor A/)).toBeInTheDocument();
  expect(screen.getByText(/Fuente no disponible/)).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Abrir directorio" }));
  expect(
    await screen.findByText("Proveedor institucional"),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Fuente confirmada por personal/),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "555-0100" })).toHaveAttribute(
    "href",
    "tel:555-0100",
  );
  expect(
    screen.getByRole("link", { name: "contacto@example.test" }),
  ).toHaveAttribute("href", "mailto:contacto@example.test");
  await user.type(screen.getByLabelText("Buscar proveedor"), "Proveedor");
  await user.selectOptions(screen.getByLabelText("Categoría"), "medical");
  await waitFor(() =>
    expect(assistanceMock).toHaveBeenCalledWith("synthetic-token", "medical"),
  );
  await waitFor(() =>
    expect(providersMock).toHaveBeenCalledWith("synthetic-token"),
  );
});

test("M11 identifica datos sintéticos y la página gestor ofrece administración de fuente", async () => {
  managedProvidersMock.mockResolvedValue({
    providers: [
      {
        id: "provider-1",
        organizationId: "org-a",
        dataOrigin: "synthetic",
        name: "Proveedor sintético",
        category: "medical",
        specialty: null,
        services: [],
        location: null,
        serviceArea: null,
        visibility: "insured",
        status: "active",
        effectiveFrom: "2026-12-01",
        effectiveUntil: null,
        source: {
          name: "Fuente de prueba",
          url: null,
          updatedAt: "2026-12-01",
          verifiedAt: "2026-12-02",
        },
        contacts: [],
      },
    ],
  });
  renderWithRole("insurer_manager", <AssistancePage />);
  expect(
    await screen.findByText(/Directorio de demostración/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Registrar proveedor" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText(/Confirmo que la fuente/)).toBeRequired();
});

test("M11 permite al gestor registrar fuentes y cambiar estados de sus contactos y proveedores", async () => {
  const baseProvider = {
    id: "provider-a",
    organizationId: "org-a",
    dataOrigin: "institutional" as const,
    name: "Proveedor A",
    category: "medical",
    specialty: null,
    services: [],
    location: null,
    serviceArea: null,
    visibility: "insured",
    status: "active",
    effectiveFrom: "2026-12-01",
    effectiveUntil: null,
    source: {
      name: "Fuente A",
      url: null,
      updatedAt: "2026-12-01",
      verifiedAt: "2026-12-02",
    },
    contacts: [
      {
        id: "contact-a",
        dataOrigin: "institutional" as const,
        name: "Contacto A",
        role: null,
        phone: "555-0100",
        email: null,
        isActive: false,
        source: {
          name: "Fuente contacto",
          url: null,
          updatedAt: "2026-12-01",
          verifiedAt: "2026-12-02",
        },
      },
    ],
  };
  const inactiveProvider = {
    ...baseProvider,
    id: "provider-b",
    name: "Proveedor B",
    status: "inactive",
    contacts: [
      { ...baseProvider.contacts[0], id: "contact-b", isActive: true },
    ],
  };
  managedProvidersMock.mockResolvedValue({
    providers: [baseProvider, inactiveProvider],
  });
  createProviderMock.mockResolvedValue({ provider: baseProvider });
  createContactMock.mockResolvedValue({ contact: baseProvider.contacts[0] });
  updateProviderMock.mockResolvedValue({ provider: baseProvider });
  updateContactMock.mockResolvedValue({ contact: baseProvider.contacts[0] });
  renderWithRole("insurer_manager", <AssistancePage />);

  const providerForm = screen
    .getByRole("heading", { name: "Registrar proveedor" })
    .closest("section")
    ?.querySelector("form");
  expect(providerForm).not.toBeNull();
  fireEvent.change(screen.getByLabelText("Nombre del proveedor"), {
    target: { value: "Proveedor nuevo" },
  });
  fireEvent.change(within(providerForm!).getByLabelText("Tipo de proveedor"), {
    target: { value: "medical" },
  });
  fireEvent.change(
    within(providerForm!).getByLabelText(
      "Agregar otros servicios, separados por coma",
    ),
    {
      target: { value: "Consulta, , Terapia" },
    },
  );
  fireEvent.change(screen.getByLabelText("Origen de la información"), {
    target: { value: "Fuente comprobada" },
  });
  fireEvent.change(
    within(providerForm!).getByLabelText("Última actualización"),
    {
      target: { value: "01122026" },
    },
  );
  fireEvent.change(
    within(providerForm!).getByLabelText("Fecha de inicio de vigencia"),
    {
      target: { value: "01122026" },
    },
  );
  fireEvent.click(screen.getByLabelText(/Confirmo que la fuente/));
  fireEvent.submit(providerForm!);
  expect(
    await screen.findByText("Proveedor registrado con la fuente indicada."),
  ).toBeInTheDocument();
  expect(createProviderMock).toHaveBeenCalledWith(
    "synthetic-token",
    expect.objectContaining({
      services: ["Consulta", "Terapia"],
      specialty: null,
      location: null,
      sourceUrl: null,
    }),
  );

  fireEvent.change(screen.getByLabelText("Nombre del proveedor"), {
    target: { value: "Proveedor A" },
  });
  fireEvent.submit(providerForm!);
  expect(
    await screen.findByText(/ya está en la red de su organización/),
  ).toBeInTheDocument();
  expect(createProviderMock).toHaveBeenCalledTimes(1);
  const providerCard = screen.getByText("Proveedor A").closest("article");
  fireEvent.click(
    within(providerCard!).getByRole("button", { name: "Editar proveedor" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Editar proveedor" }),
  ).toBeInTheDocument();
  const editForm = screen
    .getByRole("heading", { name: "Editar proveedor" })
    .closest("section")
    ?.querySelector("form");
  expect(within(editForm!).getByLabelText("Nombre del proveedor")).toHaveValue(
    "Proveedor A",
  );
  fireEvent.click(within(editForm!).getByLabelText(/Confirmo que la fuente/));
  fireEvent.submit(editForm!);
  await waitFor(() =>
    expect(updateProviderMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-a",
      expect.objectContaining({
        name: "Proveedor A",
        verificationConfirmed: true,
      }),
    ),
  );

  const contactForm = within(providerCard!)
    .getByLabelText("Nombre del contacto")
    .closest("form");
  fireEvent.change(within(contactForm!).getByLabelText("Nombre del contacto"), {
    target: { value: "Contacto nuevo" },
  });
  fireEvent.change(
    within(contactForm!).getByLabelText("Origen de la información"),
    {
      target: { value: "Fuente contacto" },
    },
  );
  fireEvent.change(
    within(contactForm!).getByLabelText("Última actualización de la fuente"),
    {
      target: { value: "01122026" },
    },
  );
  fireEvent.change(within(contactForm!).getByLabelText("Teléfono"), {
    target: { value: "555-0101" },
  });
  fireEvent.click(
    within(contactForm!).getByLabelText(/Confirmo que verifiqué este contacto/),
  );
  fireEvent.submit(contactForm!);
  await waitFor(() =>
    expect(createContactMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-a",
      expect.objectContaining({ role: null, email: null, sourceUrl: null }),
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "Desactivar proveedor" }));
  await waitFor(() =>
    expect(updateProviderMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-a",
      { status: "inactive" },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reactivar proveedor" }));
  await waitFor(() =>
    expect(updateProviderMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-b",
      { status: "active" },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reactivar contacto" }));
  await waitFor(() =>
    expect(updateContactMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-a",
      "contact-a",
      { isActive: true },
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Desactivar contacto" }));
  await waitFor(() =>
    expect(updateContactMock).toHaveBeenCalledWith(
      "synthetic-token",
      "provider-b",
      "contact-b",
      { isActive: false },
    ),
  );
});

test("M14 suprime estadísticas por debajo de cinco titulares", async () => {
  businessMock.mockResolvedValue({
    dashboard: {
      organization: { id: "org-a", name: "Aseguradora", isActive: true },
      products: { total: 0, active: 0, items: [] },
      providers: { total: 0, active: 0, items: [] },
      knowledge: { total: 0, published: 0 },
      statistics: {
        available: false,
        minimumCohort: 5,
        reason: "El grupo no alcanza el umbral.",
      },
      privacy:
        "No se exponen pólizas individuales, documentos personales ni datos financieros.",
    },
  });
  renderWithRole("insurer_manager", <BusinessDashboardPage />);
  expect(
    await screen.findByRole("heading", { name: "Aseguradora" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/mínimo de 5 titulares/)).toBeInTheDocument();
  expect(
    await screen.findByText(/no se exponen pólizas individuales/i),
  ).toBeInTheDocument();
});

test("M14 muestra solo los agregados autorizados y los elementos institucionales disponibles", async () => {
  businessMock.mockResolvedValue({
    dashboard: {
      organization: null,
      products: {
        total: 1,
        active: 1,
        items: [
          {
            id: "product",
            name: "Producto",
            policyType: "medical",
            isActive: true,
          },
        ],
      },
      providers: {
        total: 1,
        active: 1,
        items: [
          {
            id: "provider",
            name: "Red A",
            category: "medical",
            source: { name: "Fuente A" },
          },
        ],
      },
      knowledge: { total: 2, published: 1 },
      statistics: {
        available: true,
        minimumCohort: 5,
        insuredCount: 8,
        policyCount: 10,
      },
      privacy: "Sin datos personales.",
    },
  });
  renderWithRole("insurer_manager", <BusinessDashboardPage />);
  expect(await screen.findByText("Producto")).toBeInTheDocument();
  expect(
    screen.getByText(/Titulares del grupo/).parentElement,
  ).toHaveTextContent("8");
  expect(screen.getByText("Producto")).toBeInTheDocument();
  expect(screen.getByText("Red A")).toBeInTheDocument();
  expect(
    screen.getByText(/1 artículos publicados y 1 borradores/),
  ).toBeInTheDocument();
});

test("M15 presenta únicamente estado agregado y declara integraciones pendientes", async () => {
  platformMock.mockResolvedValue({
    dashboard: {
      users: {
        byRole: { insured: 3, insurer_manager: 1 },
        byStatus: { active: 4 },
      },
      organizations: { byStatus: { true: 1 } },
      privacyRequests: { byStatus: {} },
      services: {
        database: "available",
        email: "disabled",
        n8n: "not_configured",
        aiProvider: "deepseek",
      },
      aiConsumption: {
        budgetLimitUsd: "0.10",
        committedUsd: "0.002500000",
        attempts: 1,
      },
      security: ["Acceso privado por rol."],
      audit: {
        available: false,
        reason: "No existe registro de auditoría consultable.",
      },
      privacy: "Sin contenido privado.",
    },
  });
  organizationsMock.mockResolvedValue({ organizations: [] });
  requestsMock.mockResolvedValue({ requests: [] });
  renderWithRole("platform_admin", <PlatformAdminPage />);
  expect(
    await screen.findByRole("heading", { name: "Administración del sistema" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Sin configurar")).toBeInTheDocument();
  expect(screen.getByText("DeepSeek")).toBeInTheDocument();
  expect(screen.getByText("Disponible")).toBeInTheDocument();
  expect(screen.queryByText("available")).not.toBeInTheDocument();
  expect(
    screen.getByText(/no existe registro de auditoría consultable/i),
  ).toBeInTheDocument();
  expect(screen.queryByText(/API key/i)).not.toBeInTheDocument();
});

test("M15 administra organizaciones, solicitudes y roles permitidos desde la interfaz", async () => {
  const user = userEvent.setup();
  platformMock.mockResolvedValue({
    dashboard: {
      users: {
        byRole: { insured: 2, custom_role: 1 },
        byStatus: { active: 3 },
      },
      organizations: { byStatus: { true: 1, false: 1 } },
      privacyRequests: { byStatus: { received: 1, in_review: 1 } },
      services: {
        database: "available",
        email: "disabled",
        n8n: "not_configured",
        aiProvider: "simulated",
      },
      aiConsumption: {
        budgetLimitUsd: "0.10",
        committedUsd: "0.00",
        attempts: 0,
      },
      security: ["Acceso por rol."],
      audit: { available: true, reason: "" },
      privacy: "Resumen agregado.",
    },
  });
  organizationsMock.mockResolvedValue({
    organizations: [
      {
        id: "org-active",
        name: "Aseguradora activa",
        legalId: "SINT-A",
        isActive: true,
      },
      {
        id: "org-inactive",
        name: "Aseguradora inactiva",
        legalId: "SINT-B",
        isActive: false,
      },
    ],
  });
  requestsMock.mockResolvedValue({
    requests: [
      {
        id: "request-received",
        requestType: "access",
        status: "received",
        createdAt: "2026-12-01",
      },
      {
        id: "request-deletion",
        requestType: "deletion",
        status: "received",
        createdAt: "2026-12-02",
      },
      {
        id: "request-review",
        requestType: "rectification",
        status: "in_review",
        createdAt: "2026-12-02",
      },
    ],
  });
  const userToAssign = {
    id: "user-a",
    fullName: "Persona sintética",
    email: "persona@example.test",
    role: "insured",
    status: "active",
    organizationId: null,
  };
  findUserMock.mockResolvedValue({ user: userToAssign });
  createOrganizationMock.mockResolvedValue({
    organization: {
      id: "org-new",
      name: "Nueva",
      legalId: "SINT-C",
      isActive: true,
    },
  });
  assignUserMock.mockResolvedValue({ user: userToAssign });
  updateOrganizationMock.mockResolvedValue({
    organization: {
      id: "org-active",
      name: "Aseguradora activa",
      legalId: "SINT-A",
      isActive: false,
    },
  });
  updateRequestMock.mockResolvedValue({
    request: { id: "request-received", status: "in_review" },
  });
  renderWithRole("platform_admin", <PlatformAdminPage />);
  expect(
    await screen.findByRole("heading", { name: "Administración del sistema" }),
  ).toBeInTheDocument();

  expect(
    screen.getByText("Acceso a datos", { selector: "strong" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("access")).not.toBeInTheDocument();

  // La baja la ejecuta el titular: sin botones de transición.
  const deletion = screen.getByText("Eliminación de la cuenta", {
    selector: "strong",
  });
  expect(
    within(deletion.closest("li")!).queryByRole("button"),
  ).not.toBeInTheDocument();
  expect(
    screen.getAllByRole("button", { name: "Iniciar revisión" }),
  ).toHaveLength(1);

  await user.type(
    screen.getByLabelText("Nombre institucional"),
    "Aseguradora nueva",
  );
  await user.type(
    screen.getByLabelText("Identificador legal institucional"),
    "SINT-C",
  );
  await user.click(
    screen.getByRole("button", { name: "Registrar organización" }),
  );
  await waitFor(() => expect(createOrganizationMock).toHaveBeenCalled());
  await user.click(screen.getByRole("button", { name: "Desactivar" }));
  await waitFor(() =>
    expect(updateOrganizationMock).toHaveBeenCalledWith(
      "synthetic-token",
      "org-active",
      false,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Activar" }));
  await waitFor(() =>
    expect(updateOrganizationMock).toHaveBeenCalledWith(
      "synthetic-token",
      "org-inactive",
      true,
    ),
  );

  await user.click(screen.getByRole("button", { name: "Iniciar revisión" }));
  await waitFor(() =>
    expect(updateRequestMock).toHaveBeenCalledWith(
      "synthetic-token",
      "request-received",
      "in_review",
    ),
  );
  await user.click(screen.getByRole("button", { name: "Completar" }));
  await waitFor(() =>
    expect(updateRequestMock).toHaveBeenCalledWith(
      "synthetic-token",
      "request-review",
      "completed",
    ),
  );
  await user.click(screen.getByRole("button", { name: "Rechazar" }));
  await waitFor(() =>
    expect(updateRequestMock).toHaveBeenCalledWith(
      "synthetic-token",
      "request-review",
      "rejected",
    ),
  );

  await user.type(
    screen.getByLabelText("Correo de la cuenta"),
    "persona@example.test",
  );
  await user.click(screen.getByRole("button", { name: "Buscar cuenta" }));
  expect(await screen.findByText(/Persona sintética/)).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Rol"), "insurer_manager");
  await user.selectOptions(screen.getByLabelText("Organización"), "org-active");
  await user.click(screen.getByRole("button", { name: "Guardar acceso" }));
  await waitFor(() =>
    expect(assignUserMock).toHaveBeenCalledWith(
      "synthetic-token",
      "user-a",
      "insurer_manager",
      "org-active",
    ),
  );

  await user.type(
    screen.getByLabelText("Correo de la cuenta"),
    "persona@example.test",
  );
  await user.click(screen.getByRole("button", { name: "Buscar cuenta" }));
  await screen.findByText(/Persona sintética/);
  await user.selectOptions(screen.getByLabelText("Rol"), "insured");
  await user.click(screen.getByRole("button", { name: "Guardar acceso" }));
  await waitFor(() =>
    expect(assignUserMock).toHaveBeenCalledWith(
      "synthetic-token",
      "user-a",
      "insured",
      null,
    ),
  );
  expect(
    screen.getAllByRole("option").map((option) => option.getAttribute("value")),
  ).not.toContain("platform_admin");
}, 20_000);

test("directorio combina filtros de aseguradora, provincia, categoría, especialidad, servicio y nombre sin nuevas consultas", async () => {
  const user = userEvent.setup();
  const base = {
    id: "p-a",
    organizationId: "org-a",
    organizationName: "Aseguradora Altura",
    dataOrigin: "synthetic" as const,
    name: "Clínica Horizonte",
    category: "Clínica",
    specialty: "Medicina general",
    services: ["Consulta general"],
    location: "San José",
    serviceArea: "San José",
    visibility: "insured",
    status: "active",
    effectiveFrom: "2026-01-01",
    effectiveUntil: null,
    source: {
      name: "Demostración",
      url: null,
      updatedAt: "2026-12-09",
      verifiedAt: "2026-12-09",
    },
    contacts: [],
  };
  providersMock.mockResolvedValue({
    providers: [
      base,
      {
        ...base,
        id: "p-b",
        organizationId: "org-b",
        organizationName: "Aseguradora Brisanova",
        name: "Taller Camino",
        category: "Taller",
        specialty: "Mecánica",
        services: ["Reparación"],
        location: "Limón",
      },
    ],
  });
  const listCatalog = jest
    .spyOn(catalogService, "listCatalog")
    .mockImplementation(async (_token, catalog) => ({
      items: (catalog === "province" ? ["San José", "Limón"] : []).map(
        (label) => ({ label }) as catalogService.CatalogItem,
      ),
    }));
  renderWithRole("insured", <AssistancePage />, "/asegurado/proveedores");
  await screen.findByRole("heading", { name: "Clínica Horizonte" });
  await screen.findByLabelText("Provincia");
  for (const [label, value] of [
    ["Aseguradora", "org-a"],
    ["Provincia", "San José"],
    ["Categoría", "Clínica"],
    ["Especialidad", "Medicina general"],
    ["Tipo de servicio", "Consulta general"],
  ])
    await user.selectOptions(screen.getByLabelText(label!), value!);
  await user.type(screen.getByLabelText("Buscar proveedor"), "Horizonte");
  expect(
    screen.getByRole("heading", { name: "Clínica Horizonte" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Taller Camino" }),
  ).not.toBeInTheDocument();
  expect(providersMock).toHaveBeenCalledTimes(1);
  expect(screen.getAllByText(/Directorio de demostración/)).toHaveLength(1);
  listCatalog.mockRestore();
});
