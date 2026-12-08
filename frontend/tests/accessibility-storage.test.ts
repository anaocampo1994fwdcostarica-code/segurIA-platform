import {
  clearPreferences,
  loadPreferences,
  sanitizePreferences,
  savePreferences,
} from "../src/accessibility/storage";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
} from "../src/accessibility/types";

describe("persistencia de preferencias de accesibilidad", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it("usa la clave versionada y guarda solo preferencias no sensibles", () => {
    savePreferences({ ...DEFAULT_PREFERENCES, textSize: 150, theme: "dark" });
    expect(PREFERENCES_STORAGE_KEY).toBe("seguria:a11y-preferences:v1");
    const stored = JSON.parse(
      window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}",
    );
    expect(Object.keys(stored).sort()).toEqual(
      [
        "colorVision",
        "highContrast",
        "highlightLinks",
        "motion",
        "speechRate",
        "textSize",
        "textSpacing",
        "theme",
      ].sort(),
    );
    expect(loadPreferences()).toMatchObject({ textSize: 150, theme: "dark" });
  });

  it("el tema retirado 'system' se sanea a 'light' y la clave sobrante se elimina", () => {
    expect(sanitizePreferences({ theme: "system" }).theme).toBe("light");
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ theme: "system" }),
    );
    expect(loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES });
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });

  it("no guarda nada si las preferencias son las de por defecto", () => {
    savePreferences({ ...DEFAULT_PREFERENCES, textSize: 150 });
    savePreferences({ ...DEFAULT_PREFERENCES });
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });

  it("descarta valores inválidos y fuera de rango con lista blanca", () => {
    const result = sanitizePreferences({
      textSize: 999,
      theme: "neon",
      highContrast: "sí",
      colorVision: "xyz",
      highlightLinks: true,
      textSpacing: 1,
      motion: "fast",
      speechRate: 5,
      extra: "ignorado",
    });
    expect(result).toEqual({ ...DEFAULT_PREFERENCES, highlightLinks: true });
    expect(result).not.toHaveProperty("extra");
  });

  it.each([null, 5, "texto", [], undefined])(
    "devuelve los valores por defecto ante %p",
    (raw) => {
      expect(sanitizePreferences(raw)).toEqual(DEFAULT_PREFERENCES);
    },
  );

  it("tolera JSON corrupto", () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, "{no es json");
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("tolera localStorage bloqueado (SecurityError) sin lanzar", () => {
    jest.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError");
    });
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(() =>
      savePreferences({ ...DEFAULT_PREFERENCES, textSize: 125 }),
    ).not.toThrow();
    expect(() => clearPreferences()).not.toThrow();
  });

  it("tolera errores de escritura (cuota excedida)", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("cuota", "QuotaExceededError");
    });
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError");
    });
    expect(() =>
      savePreferences({ ...DEFAULT_PREFERENCES, textSize: 125 }),
    ).not.toThrow();
    expect(() => clearPreferences()).not.toThrow();
  });
});
