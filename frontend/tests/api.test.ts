import { apiRequest, ApiError } from "../src/services/api";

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
