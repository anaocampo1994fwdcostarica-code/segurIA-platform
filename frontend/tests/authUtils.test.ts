import { safeInternalPath } from "../src/auth/safeRedirect";
import { ApiError } from "../src/services/api";
import {
  describeApiError,
  errorCategory,
  fieldMessage,
} from "../src/services/apiErrors";
import { parseFieldErrors } from "../src/types/api";
import {
  parseCsrfToken,
  parseIdentity,
  parseSessionResponse,
} from "../src/types/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

describe("safeInternalPath", () => {
  it.each([
    ["/mi-cuenta", "/mi-cuenta"],
    ["/seguros/medico?x=1", "/seguros/medico?x=1"],
  ])("acepta destinos internos %s", (input, expected) =>
    expect(safeInternalPath(input)).toBe(expected),
  );

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil",
    "/ok\nHeader: x",
    "/iniciar-sesion",
    "/restablecer-contrasena#token=x",
    undefined,
    42,
    `/${"a".repeat(600)}`,
  ])("rechaza redirecciones abiertas o bucles: %s", (input) =>
    expect(safeInternalPath(input)).toBe("/mi-cuenta"),
  );
});

describe("contrato real de errores de validación", () => {
  it("extrae detalles.fields [{path,message}] de forma defensiva", () => {
    expect(
      parseFieldErrors({ fields: [{ path: "password", message: "x" }] }),
    ).toEqual([{ path: "password", message: "x" }]);
    expect(parseFieldErrors([{ campo: "email", mensaje: "y" }])).toEqual([
      { path: "email", message: "y" },
    ]);
    expect(
      parseFieldErrors({
        fields: [1, null, { path: 3 }, { path: "a", message: "b" }],
      }),
    ).toHaveLength(1);
    expect(parseFieldErrors("texto")).toEqual([]);
    expect(parseFieldErrors(undefined)).toEqual([]);
    expect(
      parseFieldErrors({
        fields: Array.from({ length: 50 }, () => ({ path: "a", message: "b" })),
      }),
    ).toHaveLength(20);
  });

  it("ApiError conserva fieldErrors y Retry-After", () => {
    const error = new ApiError("http", "m", {
      status: 400,
      detalles: { fields: [{ path: "email", message: "Invalid email" }] },
      retryAfterSeconds: 30,
    });
    expect(error.fieldErrors).toEqual([
      { path: "email", message: "Invalid email" },
    ]);
    expect(error.retryAfterSeconds).toBe(30);
  });

  it("describe errores con textos propios, nunca con el texto del servidor", () => {
    const http = (status: number, extra = {}) =>
      new ApiError("http", "TEXTO <b>DEL SERVIDOR</b>", { status, ...extra });
    const policy = http(400, {
      detalles: {
        fields: [
          {
            path: "password",
            message: "La contraseña es demasiado común o repetitiva",
          },
        ],
      },
    });
    expect(describeApiError(policy, "x")).toMatch(/común o repetitiva/);
    expect(
      describeApiError(
        http(400, {
          detalles: { fields: [{ path: "password", message: "otra" }] },
        }),
        "x",
      ),
    ).toMatch(/15 y 64/);
    expect(
      describeApiError(
        http(400, { detalles: { fields: [{ path: "email", message: "e" }] } }),
        "x",
      ),
    ).toMatch(/correo/);
    expect(describeApiError(http(400), "base")).toBe("base");
    expect(
      describeApiError(http(429, { retryAfterSeconds: 600 }), "x"),
    ).toMatch(/10 minutos/);
    expect(describeApiError(http(429, { retryAfterSeconds: 30 }), "x")).toMatch(
      /un minuto/,
    );
    expect(describeApiError(http(429), "x")).toMatch(/más tarde/);
    expect(describeApiError(http(503), "x")).toMatch(/no está disponible/);
    expect(describeApiError(http(403), "x")).toMatch(/origen/);
    expect(describeApiError(new ApiError("timeout", "t"), "x")).toMatch(
      /tardó/,
    );
    expect(describeApiError(new ApiError("network", "n"), "x")).toMatch(
      /conectar/,
    );
    expect(describeApiError(http(500), "fallback")).toBe("fallback");
    expect(describeApiError(new Error("interno"), "fallback")).toBe("fallback");
    for (const error of [policy, http(500), http(503)])
      expect(describeApiError(error, "x")).not.toContain("SERVIDOR");
    expect(fieldMessage({ path: "fullName", message: "" })).toMatch(/nombre/);
    expect(fieldMessage({ path: "legalDecisions.0", message: "" })).toMatch(
      /legales/,
    );
    expect(fieldMessage({ path: "otro", message: "" })).toMatch(/Revise/);
  });

  it("distingue las categorías de error", () => {
    const http = (status: number) => new ApiError("http", "m", { status });
    expect(errorCategory(http(400))).toBe("validation");
    expect(errorCategory(http(401))).toBe("unauthorized");
    expect(errorCategory(http(403))).toBe("forbidden");
    expect(errorCategory(http(429))).toBe("rate_limited");
    expect(errorCategory(http(503))).toBe("unavailable");
    expect(errorCategory(http(500))).toBe("unexpected");
    expect(errorCategory(new ApiError("aborted", "a"))).toBe("aborted");
    expect(errorCategory(new ApiError("invalid_response", "i"))).toBe(
      "unexpected",
    );
    expect(errorCategory("x")).toBe("unexpected");
  });
});

describe("validadores de respuestas", () => {
  const user = { id: "u", fullName: "N", role: "insured" };
  it("aceptan el contrato y rechazan formas inesperadas", () => {
    expect(
      parseSessionResponse({
        accessToken: "a",
        expiresIn: 900,
        csrfToken: "c",
        user,
      }).user,
    ).toEqual(user);
    expect(() =>
      parseSessionResponse({
        accessToken: "a",
        expiresIn: 900,
        csrfToken: "c",
        user: { ...user, role: "root" },
      }),
    ).toThrow();
    expect(() => parseSessionResponse(null)).toThrow();
    expect(
      parseIdentity({
        user: { ...user, email: "e@example.test", status: "active" },
      }).email,
    ).toBe("e@example.test");
    expect(() => parseIdentity({ user })).toThrow();
    expect(parseCsrfToken({ csrfToken: "t" })).toBe("t");
    expect(() => parseCsrfToken({ csrfToken: "" })).toThrow();
  });
});
