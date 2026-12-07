// Tarea 1.7: contratos HTTP del Centro de Privacidad (cliente simulado).
import { apiRequest } from "../src/services/api";
import * as privacy from "../src/services/privacyService";

jest.mock("../src/services/api", () => ({ apiRequest: jest.fn() }));
const request = apiRequest as jest.Mock;
const auth = { Authorization: "Bearer t" };

it("usa rutas Bearer y nunca envía userId, rol ni versión legal", async () => {
  request.mockResolvedValue({});
  await privacy.getMyData("t");
  await privacy.exportMyData("t");
  await privacy.rectifyName("t", "Nombre");
  await privacy.setSpecificConsent("t", "revoked");
  await privacy.createPrivacyRequest("t", "deletion");
  await privacy.cancelPrivacyRequest("t", "r/1");
  expect(request.mock.calls).toEqual([
    ["/api/privacy/me", { headers: auth }],
    ["/api/privacy/export", { headers: auth }],
    [
      "/api/privacy/me",
      { method: "PATCH", headers: auth, body: { fullName: "Nombre" } },
    ],
    [
      "/api/privacy/consents/specific_consent",
      { method: "PUT", headers: auth, body: { decision: "revoked" } },
    ],
    [
      "/api/privacy/requests",
      { method: "POST", headers: auth, body: { requestType: "deletion" } },
    ],
    ["/api/privacy/requests/r%2F1/cancel", { method: "POST", headers: auth }],
  ]);
});
