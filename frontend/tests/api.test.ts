import { apiRequest, apiUpload, ApiError } from "../src/services/api";
import { describeUploadError } from "../src/services/apiErrors";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const response = (
  status: number,
  body?: unknown,
  contentType = "application/json",
) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "content-type": contentType },
  });

describe("apiRequest", () => {
  afterEach(() => jest.restoreAllMocks());

  it("envía JSON y devuelve respuestas exitosas", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(response(200, { ok: true }));
    await expect(
      apiRequest("/api/test", { method: "POST", body: { value: 1 } }),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/test",
      expect.objectContaining({ method: "POST", body: '{"value":1}' }),
    );
  });

  it("acepta variantes JSON y rechaza respuestas sin cuerpo", async () => {
    jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        response(200, { ok: true }, "application/problem+json"),
      );
    await expect(apiRequest("/api/test")).resolves.toEqual({ ok: true });
    jest.spyOn(global, "fetch").mockResolvedValueOnce(response(200));
    await expect(apiRequest("/api/test")).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });

  it("maneja 204 y errores HTTP con detalles", async () => {
    jest.spyOn(global, "fetch").mockResolvedValueOnce(response(204));
    await expect(apiRequest("/api/test")).resolves.toBeUndefined();
    jest.spyOn(global, "fetch").mockResolvedValueOnce(
      response(422, {
        error: "VALIDATION",
        message: "Datos inválidos",
        detalles: [{ campo: "x", mensaje: "Requerido" }],
      }),
    );
    await expect(apiRequest("/api/test")).rejects.toMatchObject({
      kind: "http",
      status: 422,
      code: "VALIDATION",
      detalles: [{ campo: "x" }],
    });
  });

  it("maneja errores inesperados, de red, timeout y cancelación", async () => {
    jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(response(500, { unexpected: true }));
    await expect(apiRequest("/api/test")).rejects.toMatchObject({
      kind: "http",
      status: 500,
    });
    jest.spyOn(global, "fetch").mockRejectedValueOnce(new Error("offline"));
    await expect(apiRequest("/api/test")).rejects.toMatchObject({
      kind: "network",
    });
    const controller = new AbortController();
    controller.abort();
    jest
      .spyOn(global, "fetch")
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(
      apiRequest("/api/test", { signal: controller.signal }),
    ).rejects.toMatchObject({ kind: "aborted" });
  });

  it("valida rutas", async () => {
    await expect(apiRequest("api/test")).rejects.toThrow("debe empezar");
  });
});

describe("ApiError", () => {
  it("conserva valores predeterminados y datos del backend", () => {
    const error = new ApiError("http", "falló", {
      status: 400,
      code: "BAD",
      body: { error: "BAD" },
    });
    expect(error.name).toBe("ApiError");
    expect(error.status).toBe(400);
    expect(error.body).toEqual({ error: "BAD" });
  });
});

describe("apiRequest: sesión", () => {
  afterEach(() => jest.restoreAllMocks());

  it("usa el mismo origen con credenciales same-origin, sin caché y con cabeceras adicionales", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(response(200, { ok: true }));
    await apiRequest("/api/auth/me", {
      headers: { Authorization: "Bearer t" },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
        headers: expect.objectContaining({
          Authorization: "Bearer t",
          Accept: "application/json",
        }),
      }),
    );
  });

  it("extrae errores por campo del contrato real y Retry-After", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "VALIDATION_ERROR",
          message: "m",
          detalles: { fields: [{ path: "email", message: "x" }] },
        }),
        {
          status: 400,
          headers: { "content-type": "application/json", "retry-after": "45" },
        },
      ),
    );
    await expect(
      apiRequest("/api/auth/login", { method: "POST", body: {} }),
    ).rejects.toMatchObject({
      status: 400,
      fieldErrors: [{ path: "email", message: "x" }],
      retryAfterSeconds: 45,
    });
  });

  it("un Retry-After inválido se ignora", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(null, {
        status: 503,
        headers: { "retry-after": "mañana" },
      }),
    );
    await expect(apiRequest("/api/x")).rejects.toMatchObject({
      status: 503,
      retryAfterSeconds: null,
    });
  });
});

describe("describeUploadError", () => {
  const http = (status: number, code?: string) =>
    new ApiError("http", "texto crudo del servidor", { status, code });
  test.each([
    [http(503, "DOCUMENT_STORAGE_UNAVAILABLE"), /almacenamiento privado/],
    [http(413, "FILE_TOO_LARGE"), /15 MB/],
    [http(400, "INVALID_PDF_UPLOAD"), /PDF válido/],
    [http(400, "INVALID_PDF_SIGNATURE"), /no parece ser un PDF/],
    [http(400, "INVALID_PDF_CONTENT"), /contenido del PDF/],
    [new ApiError("network", "x"), /Revise su conexión/],
    [new ApiError("timeout", "x"), /más de 2 minutos/],
    [http(409, "DUPLICATE_POLICY_DOCUMENT"), /ya está asociado/],
    [http(400, "PDF_LIMIT_EXCEEDED"), /límites de lectura/],
    [http(400, "INVALID_POLICY"), /no es su PDF/],
    [http(401, "UNAUTHORIZED"), /sesión venció/],
    [http(503), /no está disponible temporalmente/],
    [http(500), /problema al procesar/],
  ])("traduce el error %#", (error, text) => {
    const message = describeUploadError(error, "fallback");
    expect(message).toMatch(text);
    expect(message).not.toMatch(/texto crudo/);
  });
});

test("el texto de reserva queda solo para errores desconocidos", () => {
  expect(
    describeUploadError(
      new ApiError("http", "x", { status: 418, code: "DESCONOCIDO" }),
      "fallback",
    ),
  ).toBe("fallback");
  expect(describeUploadError(new Error("x"), "fallback")).toBe("fallback");
});

describe("apiUpload", () => {
  test("conserva código y estado del error del backend", async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      response(503, { error: "DOCUMENT_STORAGE_UNAVAILABLE", message: "x" }),
    );
    await expect(
      apiUpload("/api/documents", new FormData(), "t"),
    ).rejects.toMatchObject({
      status: 503,
      code: "DOCUMENT_STORAGE_UNAVAILABLE",
    });
  });
  test("distingue red caída de tiempo límite", async () => {
    (globalThis.fetch as jest.Mock).mockRejectedValueOnce(new Error("down"));
    await expect(
      apiUpload("/api/documents", new FormData(), "t"),
    ).rejects.toMatchObject({
      kind: "network",
    });
  });
});
