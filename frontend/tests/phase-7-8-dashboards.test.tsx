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

test("M01 muestra cifras autorizadas y mantiene CRC y USD separados", async () => {
  financeSummaryMock.mockResolvedValue({
    summary: {
      from: null,
      to: null,
      policyId: null,
      monthly: [],
      methodology: "",
      currencies: [
        {
          currency: "CRC",
          expenses: "123456789012345.67",
          premiums: "0.00",
          deductible: "0.00",
          copay: "0.00",
          outOfPocket: "0.00",
          other: "0.00",
          reimbursementsReceived: "0.00",
          totalOutflow: "123456789012345.67",
        },
        {
          currency: "USD",
          expenses: "12.34",
          premiums: "0.00",
          deductible: "0.00",
          copay: "0.00",
          outOfPocket: "0.00",
          other: "0.00",
          reimbursementsReceived: "1.00",
          totalOutflow: "12.34",
        },
      ],
    },
  });
  dashboardMock.mockResolvedValue({
    dashboard: {
      generatedAt: "2026-12-07T12:00:00.000Z",
      policies: {
        total: 1,
        active: 1,
        pendingAnalysis: 0,
        upcomingRenewals: [],
      },
      documents: { total: 2 },
      claims: { total: 1, byStatus: { in_review: 1 }, upcomingDeadlines: [] },
      finance: {
        currencies: [
          {
            currency: "CRC",
            expenses: "123456789012345.67",
            reimbursementsReceived: "0.00",
          },
          {
            currency: "USD",
            expenses: "12.34",
            reimbursementsReceived: "1.00",
          },
        ],
        monthly: [],
        from: null,
        to: null,
        policyId: null,
        methodology: "",
      },
      notifications: { available: false, items: [], reason: "No disponible." },
      quickLinks: [{ label: "Asistencia", href: "/asegurado/asistencia" }],
      ai: { automaticRequests: false },
    },
  });
  renderWithRole("insured", <InsuredDashboardPage />);
  expect(
    await screen.findByRole("heading", {
      name: "Bienvenida, Persona Sintética",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText("Portal del asegurado")).toBeInTheDocument();
  expect(
    await screen.findByText(/₡123\s456\s789\s012\s345,67/),
  ).toBeInTheDocument();
  expect(screen.getByText(/^USD\s12,34$/)).toBeInTheDocument();
  expect(
    screen.queryByText(/no hace consultas automáticas/i),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Notificaciones sin leer/)).not.toBeInTheDocument();
  expect(dashboardMock).toHaveBeenCalledWith("synthetic-token");
});

test("M01 muestra vencimientos, fechas de seguimiento y el estado vacío de Finance", async () => {
  dashboardMock.mockResolvedValue({
    dashboard: {
      generatedAt: "2026-12-07T12:00:00.000Z",
      policies: {
        total: 1,
        active: 0,
        pendingAnalysis: 1,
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
      documents: { total: 0 },
      claims: {
        total: 1,
        byStatus: { in_review: 1 },
        activeFollowUps: [
          {
            id: "c1",
            title: "Reembolso sintético",
            status: "in_review",
            nextDeadline: "2026-12-18",
          },
        ],
        pendingRequirements: [],
        informationRequired: [],
        receiptsToConfirm: [],
        upcomingDeadlines: [
          {
            id: "c1",
            title: "Reembolso sintético",
            status: "in_review",
            nextDeadline: "2026-12-18",
            currency: "CRC",
          },
        ],
      },
      finance: {
        currencies: [],
        monthly: [],
        from: null,
        to: null,
        policyId: null,
        methodology: "",
      },
      notifications: { available: true, items: [], reason: "Disponible." },
      quickLinks: [],
      ai: { automaticRequests: false },
    },
  });
  renderWithRole("insured", <InsuredDashboardPage />);
  expect(
    await screen.findByText(/Aseguradora no indicada/),
  ).toBeInTheDocument();
  expect(screen.getByText(/13 días restantes/)).toBeInTheDocument();
  expect(screen.getByText("Reembolso sintético")).toBeInTheDocument();
  expect(screen.getByText(/En revisión/)).toBeInTheDocument();
  expect(screen.queryByText(/in_review/)).not.toBeInTheDocument();
  expect(
    screen.getByText(
      "No hay movimientos financieros en el período seleccionado.",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Notificaciones:/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Ver notificaciones" }),
  ).not.toBeInTheDocument();
});

test("M01 resume gestiones reales y calcula finanzas por período sin mezclar monedas", async () => {
  const actor = userEvent.setup();
  dashboardMock.mockResolvedValue({
    dashboard: {
      generatedAt: "2026-12-10T12:00:00.000Z",
      policies: {
        total: 1,
        active: 1,
        pendingAnalysis: 0,
        missingRenewalDate: 0,
        upcomingRenewals: [],
      },
      documents: { total: 1 },
      claims: {
        total: 1,
        byStatus: { information_required: 1 },
        upcomingDeadlines: [],
        pendingRequirements: [
          {
            claimId: "claim-1",
            claimTitle: "Reembolso médico",
            claimStatus: "information_required",
            requirementId: "req-1",
            title: "Factura",
          },
        ],
        activeFollowUps: [
          {
            id: "claim-1",
            title: "Reembolso médico",
            status: "information_required",
            nextDeadline: "2026-12-12",
          },
        ],
        informationRequired: [
          {
            id: "claim-1",
            title: "Reembolso médico",
            status: "information_required",
            nextDeadline: "2026-12-12",
          },
        ],
        receiptsToConfirm: [],
      },
      finance: {
        from: null,
        to: null,
        policyId: null,
        currencies: [],
        monthly: [],
        methodology: "",
      },
      notifications: { available: true, items: [], reason: "" },
      quickLinks: [
        ["Mis pólizas", "/asegurado/polizas"],
        ["Mis beneficios", "/asegurado/beneficios"],
        ["Estimar costos", "/asegurado/estimar-costos"],
        ["Preanálisis de cobertura", "/asegurado/preanalisis"],
        ["Reembolsos", "/asegurado/reembolsos"],
        ["Mis finanzas", "/asegurado/finanzas"],
        ["SeguroChat", "/asegurado/copilot"],
        ["Asistencias", "/asegurado/asistencia"],
      ].map(([label, href]) => ({ label, href })),
      ai: { automaticRequests: false },
    },
  });
  financeSummaryMock.mockResolvedValue({
    summary: {
      from: null,
      to: null,
      policyId: null,
      monthly: [],
      methodology: "",
      currencies: [
        {
          currency: "CRC",
          expenses: "500.00",
          premiums: "0.00",
          deductible: "0.00",
          copay: "0.00",
          outOfPocket: "500.00",
          other: "0.00",
          reimbursementsReceived: "200.00",
          totalOutflow: "500.00",
        },
      ],
    },
  });
  claimsMock.mockResolvedValue({
    claims: [
      {
        id: "claim-1",
        currency: "CRC",
        eventDate: "2026-12-03",
        status: "approved",
        amountRequested: "1000.00",
        amountApproved: "600.00",
        amountReceived: "200.00",
      },
      {
        id: "claim-2",
        currency: "CRC",
        eventDate: "2026-12-04",
        status: "submitted",
        amountRequested: "1000.00",
        amountApproved: null,
        amountReceived: "0.00",
      },
    ] as never,
  });
  expensesMock.mockResolvedValue({
    expenses: [
      {
        id: "expense-1",
        claimTrackingId: "claim-1",
        amount: "500.00",
        currency: "CRC",
        incurredOn: "2026-12-03",
      },
    ] as never,
  });

  renderWithRole("insured", <InsuredDashboardPage />);
  expect(
    await screen.findByText("Reembolso médico: Factura"),
  ).toBeInTheDocument();
  expect(financeInsightsMock).toHaveBeenCalledWith(
    "synthetic-token",
    expect.any(Object),
  );
  expect(requestFinanceInsightsMock).not.toHaveBeenCalled();
  expect(screen.getAllByText("Reembolso médico").length).toBeGreaterThan(1);
  await actor.selectOptions(
    screen.getByRole("combobox", { name: /Período/ }),
    "all",
  );
  expect(screen.getByText(/1\D*400,00/)).toBeInTheDocument();
  expect(await screen.findByText(/300,00/)).toBeInTheDocument();
  expect(
    screen.getByText("Dar seguimiento a una preautorización").parentElement,
  ).toHaveTextContent("aún no cuenta con seguimiento");
  for (const label of [
    "Mis pólizas",
    "Mis beneficios",
    "Estimar costos",
    "Preanálisis de cobertura",
    "Reembolsos",
    "Mis finanzas",
    "SeguroChat",
    "Asistencias",
  ])
    expect(screen.getByRole("link", { name: label })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/asegurado\//),
    );
  expect(
    screen.getByRole("link", { name: "Consultar mis finanzas" }),
  ).toHaveAttribute("href", "/asegurado/finanzas");

  await actor.selectOptions(
    screen.getByRole("combobox", { name: /Período/ }),
    "year",
  );
  await waitFor(() =>
    expect(financeSummaryMock).toHaveBeenLastCalledWith(
      "synthetic-token",
      expect.objectContaining({
        from: expect.stringMatching(/^\d{4}-01-01$/),
        to: expect.any(String),
      }),
    ),
  );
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
