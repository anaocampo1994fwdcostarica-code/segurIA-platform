import * as assistance from "../src/services/assistanceService";
import { getBusinessDashboard } from "../src/services/businessService";
import { getInsuredDashboard } from "../src/services/dashboardService";
import * as platform from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => ({}),
  });
  globalThis.fetch = fetchMock;
});

test("servicios de M06/M11 usan rutas autenticadas, filtros opcionales y recursos codificados", async () => {
  await assistance.getAssistance("token");
  await assistance.getAssistance("token", "medical");
  await assistance.getProviders("token");
  await assistance.getProviders("token", {
    q: "centro médico",
    category: "medical",
  });
  await assistance.listManagedProviders("token");
  await assistance.createProvider("token", { name: "Proveedor sintético" });
  await assistance.updateProvider("token", "provider/a", {
    status: "inactive",
  });
  await assistance.createProviderContact("token", "provider/a", {
    name: "Contacto sintético",
  });
  await assistance.updateProviderContact("token", "provider/a", "contact/b", {
    isActive: false,
  });

  expect(
    fetchMock.mock.calls.map(([url, init]) => [url, init.method ?? "GET"]),
  ).toEqual([
    ["/api/assistance", "GET"],
    ["/api/assistance?policyType=medical", "GET"],
    ["/api/providers", "GET"],
    ["/api/providers?q=centro+m%C3%A9dico&category=medical", "GET"],
    ["/api/organizations/current/providers", "GET"],
    ["/api/organizations/current/providers", "POST"],
    ["/api/organizations/current/providers/provider%2Fa", "PATCH"],
    ["/api/organizations/current/providers/provider%2Fa/contacts", "POST"],
    [
      "/api/organizations/current/providers/provider%2Fa/contacts/contact%2Fb",
      "PATCH",
    ],
  ]);
  expect(
    fetchMock.mock.calls.every(
      ([, init]) => init.headers.Authorization === "Bearer token",
    ),
  ).toBe(true);
});

test("servicios de dashboards y M15 mantienen Bearer, cuerpos y rol permitido", async () => {
  await getInsuredDashboard("token");
  await getBusinessDashboard("token");
  await platform.getPlatformOverview("token");
  await platform.listOrganizations("token");
  await platform.createOrganization("token", {
    name: "Aseguradora",
    legalId: "SINT-A",
  });
  await platform.updateOrganization("token", "organization/a", false);
  await platform.findUser("token", "persona+synthetic@example.test");
  await platform.assignUserAccess("token", "user/a", "insured", null);
  await platform.assignUserAccess(
    "token",
    "user/a",
    "insurer_manager",
    "organization/a",
  );
  await platform.listPrivacyRequests("token");
  await platform.updatePrivacyRequest("token", "request/a", "completed");

  expect(
    fetchMock.mock.calls.map(([url, init]) => [url, init.method ?? "GET"]),
  ).toEqual([
    ["/api/dashboard", "GET"],
    ["/api/organizations/current/business", "GET"],
    ["/api/admin/dashboard", "GET"],
    ["/api/admin/organizations", "GET"],
    ["/api/admin/organizations", "POST"],
    ["/api/admin/organizations/organization%2Fa", "PATCH"],
    ["/api/admin/users?email=persona%2Bsynthetic%40example.test", "GET"],
    ["/api/admin/users/user%2Fa/access", "PUT"],
    ["/api/admin/users/user%2Fa/access", "PUT"],
    ["/api/admin/privacy-requests", "GET"],
    ["/api/admin/privacy-requests/request%2Fa", "PATCH"],
  ]);
  expect(
    fetchMock.mock.calls
      .slice(4)
      .every(([, init]) => init.headers.Authorization === "Bearer token"),
  ).toBe(true);
  expect(fetchMock.mock.calls[7][1].body).toBe('{"role":"insured"}');
  expect(fetchMock.mock.calls[8][1].body).toBe(
    '{"role":"insurer_manager","organizationId":"organization/a"}',
  );
});

test("las ejecuciones de automatizaciones omiten filtros vacíos y usan Bearer", async () => {
  await platform.listAutomationRuns("token");
  await platform.listAutomationRuns("token", {
    workflow: "",
    status: "",
    page: 1,
    pageSize: 10,
  });
  await platform.listAutomationRuns("token", {
    workflow: "claim-deadlines",
    status: "failed",
    page: 2,
  });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/api/admin/automation-runs",
    "/api/admin/automation-runs?page=1&pageSize=10",
    "/api/admin/automation-runs?workflow=claim-deadlines&status=failed&page=2",
  ]);
  expect(
    fetchMock.mock.calls.every(
      ([, init]) => init.headers.Authorization === "Bearer token",
    ),
  ).toBe(true);
});
