import * as service from "../src/services/authService";
import { apiRequest } from "../src/services/api";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/api", () => ({ apiRequest: jest.fn() }));
const mocked = jest.mocked(apiRequest);
beforeEach(() => mocked.mockReset().mockResolvedValue({}));

test("login normaliza el correo y envía la contraseña sin modificarla", async () => {
  await service.login("  Persona@Example.TEST ", "  Clave Con Espacios  ");
  expect(mocked).toHaveBeenCalledWith("/api/auth/login", {
    method: "POST",
    body: { email: "persona@example.test", password: "  Clave Con Espacios  " },
    signal: undefined,
  });
});

test("las operaciones por cookie envían x-csrf-token y /me envía Bearer", async () => {
  await service.refreshSession("csrf");
  await service.logout("csrf");
  await service.logout(null);
  await service.getMe("jwt");
  await service.getCsrfToken();
  expect(mocked).toHaveBeenNthCalledWith(
    1,
    "/api/auth/refresh",
    expect.objectContaining({
      method: "POST",
      headers: { "x-csrf-token": "csrf" },
    }),
  );
  expect(mocked).toHaveBeenNthCalledWith(
    2,
    "/api/auth/logout",
    expect.objectContaining({ headers: { "x-csrf-token": "csrf" } }),
  );
  expect(mocked).toHaveBeenNthCalledWith(
    3,
    "/api/auth/logout",
    expect.objectContaining({ headers: {} }),
  );
  expect(mocked).toHaveBeenNthCalledWith(
    4,
    "/api/auth/me",
    expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
  );
  expect(mocked).toHaveBeenNthCalledWith(5, "/api/auth/csrf", {
    signal: undefined,
  });
});

test("recuperación y restablecimiento usan sus contratos; la confirmación no existe en el cuerpo", async () => {
  await service.requestPasswordReset(" A@Example.test ");
  await service.resetPassword("t".repeat(43), "nueva contraseña larga");
  expect(mocked).toHaveBeenNthCalledWith(
    1,
    "/api/auth/forgot-password",
    expect.objectContaining({ body: { email: "a@example.test" } }),
  );
  expect(mocked).toHaveBeenNthCalledWith(
    2,
    "/api/auth/reset-password",
    expect.objectContaining({
      body: { token: "t".repeat(43), password: "nueva contraseña larga" },
    }),
  );
});
