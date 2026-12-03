import { resolveApiBaseUrl } from "../src/config-resolver";
import { assertManualViteEnvironment } from "../src/manual-vite-environment";

describe("resolveApiBaseUrl", () => {
  it.each([
    [undefined, ""],
    ["", ""],
    [" https://api.example.test/// ", "https://api.example.test"],
  ])("resuelve %p como %p", (raw, expected) => {
    expect(resolveApiBaseUrl(raw)).toBe(expected);
  });

  it.each([
    "not-a-url",
    "ftp://api.example.test",
    "https://user:pass@example.test",
  ])("rechaza %s", (raw) => {
    expect(() => resolveApiBaseUrl(raw)).toThrow();
  });
});

describe("assertManualViteEnvironment", () => {
  test("acepta el modo manual con proxy local", () => {
    expect(() =>
      assertManualViteEnvironment({ VITE_APP_ENV: "manual", VITE_API_URL: "" }),
    ).not.toThrow();
  });

  test("rechaza una API absoluta en modo manual", () => {
    expect(() =>
      assertManualViteEnvironment({
        VITE_APP_ENV: "manual",
        VITE_API_URL: "http://127.0.0.1:3000",
      }),
    ).toThrow("VITE_API_URL");
  });

  test("rechaza el entorno Vite incorrecto", () => {
    expect(() =>
      assertManualViteEnvironment({ VITE_APP_ENV: "development" }),
    ).toThrow("VITE_APP_ENV");
  });
});
