// Tipos, valores válidos y valores por defecto de las preferencias de accesibilidad.
// Solo contiene preferencias de interfaz no sensibles: nunca condiciones de discapacidad
// declaradas, identificadores ni contenido leído.

export const TEXT_SIZES = [100, 125, 150, 175, 200] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

// Solo claro y oscuro. Un valor guardado antes con "system" no está en la lista y se recupera como "light".
export const THEMES = ["light", "dark"] as const;
export type ThemePreference = (typeof THEMES)[number];

export const COLOR_VISION_MODES = [
  "none",
  "protanopia",
  "deuteranopia",
  "tritanopia",
  "grayscale",
] as const;
export type ColorVisionMode = (typeof COLOR_VISION_MODES)[number];

export const MOTION_MODES = ["auto", "reduced"] as const;
export type MotionMode = (typeof MOTION_MODES)[number];

export const SPEECH_RATES = [0.75, 1, 1.25] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

export interface AccessibilityPreferences {
  textSize: TextSize;
  theme: ThemePreference;
  highContrast: boolean;
  colorVision: ColorVisionMode;
  highlightLinks: boolean;
  textSpacing: boolean;
  motion: MotionMode;
  speechRate: SpeechRate;
}

export const DEFAULT_PREFERENCES: Readonly<AccessibilityPreferences> =
  Object.freeze({
    textSize: 100,
    theme: "light",
    highContrast: false,
    colorVision: "none",
    highlightLinks: false,
    textSpacing: false,
    motion: "auto",
    speechRate: 1,
  });

export const PREFERENCES_STORAGE_KEY = "seguria:a11y-preferences:v1";

export function arePreferencesDefault(
  preferences: AccessibilityPreferences,
): boolean {
  return (
    Object.keys(DEFAULT_PREFERENCES) as (keyof AccessibilityPreferences)[]
  ).every((key) => preferences[key] === DEFAULT_PREFERENCES[key]);
}
