import { resolveApiBaseUrl } from "../src/config-resolver";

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
