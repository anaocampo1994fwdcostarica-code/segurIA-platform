import {
  getRegistrationDocuments,
  registerInsured,
  resendVerification,
  verifyEmail,
} from "../src/services/authService";
import { apiRequest } from "../src/services/api";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

jest.mock("../src/services/api", () => ({
  apiRequest: jest.fn(),
}));

const mockedApiRequest = jest.mocked(apiRequest);

beforeEach(() => jest.clearAllMocks());

test("usa los contratos HTTP de autenticación sin duplicar el cliente", async () => {
  mockedApiRequest.mockResolvedValue({ ok: true });
  await getRegistrationDocuments();
  await registerInsured({
    fullName: "Persona",
    email: "persona@example.test",
    password: "password",
    legalDecisions: [],
  });
  await verifyEmail("A".repeat(43));
  await resendVerification("persona@example.test");
  expect(mockedApiRequest).toHaveBeenNthCalledWith(
    1,
    "/api/legal-documents/registration",
    { signal: undefined },
  );
  expect(mockedApiRequest).toHaveBeenNthCalledWith(
    2,
    "/api/auth/register",
    expect.objectContaining({ method: "POST" }),
  );
  expect(mockedApiRequest).toHaveBeenNthCalledWith(
    3,
    "/api/auth/verify-email",
    expect.objectContaining({ body: { token: "A".repeat(43) } }),
  );
  expect(mockedApiRequest).toHaveBeenNthCalledWith(
    4,
    "/api/auth/resend-verification",
    expect.objectContaining({ body: { email: "persona@example.test" } }),
  );
});
