import { apiRequest } from "../src/services/api";
import { getProfile, updateProfile } from "../src/services/profileService";
import {
  listIntegrationEvents,
  listIntegrations,
} from "../src/services/platformService";

jest.mock("../src/services/api", () => ({ apiRequest: jest.fn() }));

const headers = { Authorization: "Bearer t" };

test("usa los contratos de perfil e integraciones", async () => {
  await getProfile("t");
  await updateProfile("t", "Persona Sintética");
  await listIntegrations("t");
  await listIntegrationEvents("t", {
    service: "",
    outcome: "",
    page: 1,
    pageSize: 20,
  });
  await listIntegrationEvents("t", { service: "resend", outcome: "blocked" });
  expect(jest.mocked(apiRequest).mock.calls).toEqual([
    ["/api/account/profile", { headers }],
    [
      "/api/account/profile",
      { method: "PATCH", body: { fullName: "Persona Sintética" }, headers },
    ],
    ["/api/admin/integrations", { headers }],
    // Los filtros vacíos no se envían.
    ["/api/admin/integrations/events?page=1&pageSize=20", { headers }],
    [
      "/api/admin/integrations/events?service=resend&outcome=blocked",
      { headers },
    ],
  ]);
});
