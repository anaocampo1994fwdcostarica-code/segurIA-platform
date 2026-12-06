import {
  COLOR_VISION_MODES,
  DEFAULT_PREFERENCES,
  MOTION_MODES,
  PREFERENCES_STORAGE_KEY,
  SPEECH_RATES,
  TEXT_SIZES,
  THEMES,
  arePreferencesDefault,
  type AccessibilityPreferences,
} from "./types";

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // SecurityError (almacenamiento bloqueado) u otro fallo del navegador.
    return null;
  }
}

function pick<T>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Valida estrictamente un valor arbitrario: lista blanca; lo inválido vuelve al valor por defecto. */
export function sanitizePreferences(raw: unknown): AccessibilityPreferences {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_PREFERENCES };
  }
  const data = raw as Record<string, unknown>;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;
  return {
    textSize: pick(TEXT_SIZES, data.textSize, DEFAULT_PREFERENCES.textSize),
    theme: pick(THEMES, data.theme, DEFAULT_PREFERENCES.theme),
    highContrast: bool(data.highContrast, DEFAULT_PREFERENCES.highContrast),
    colorVision: pick(
      COLOR_VISION_MODES,
      data.colorVision,
      DEFAULT_PREFERENCES.colorVision,
    ),
    highlightLinks: bool(
      data.highlightLinks,
      DEFAULT_PREFERENCES.highlightLinks,
    ),
    textSpacing: bool(data.textSpacing, DEFAULT_PREFERENCES.textSpacing),
    motion: pick(MOTION_MODES, data.motion, DEFAULT_PREFERENCES.motion),
    speechRate: pick(
      SPEECH_RATES,
      data.speechRate,
      DEFAULT_PREFERENCES.speechRate,
    ),
  };
}

export function loadPreferences(): AccessibilityPreferences {
  const storage = getStorage();
  if (!storage) return { ...DEFAULT_PREFERENCES };
  try {
    const stored = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (stored === null) return { ...DEFAULT_PREFERENCES };
    const parsed: unknown = JSON.parse(stored);
    const clean = sanitizePreferences(parsed);
    // Migración: el valor retirado "system" se reescribe como "light" (recuperación segura).
    if ((parsed as { theme?: unknown } | null)?.theme === "system") {
      savePreferences(clean);
    }
    return clean;
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** Guarda las preferencias; si son las de por defecto elimina la clave (nada que recordar). */
export function savePreferences(preferences: AccessibilityPreferences): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (arePreferencesDefault(preferences)) {
      storage.removeItem(PREFERENCES_STORAGE_KEY);
    } else {
      storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    }
  } catch {
    // Cuota excedida o almacenamiento bloqueado: las preferencias siguen activas en memoria.
  }
}

export function clearPreferences(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(PREFERENCES_STORAGE_KEY);
  } catch {
    // Sin acceso al almacenamiento: no hay nada que limpiar.
  }
}
