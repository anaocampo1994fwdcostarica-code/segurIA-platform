import { createContext } from "react";
import type { SpeechStatus } from "./speech";
import type { AccessibilityPreferences } from "./types";

export interface SpeechControls {
  /** La API SpeechSynthesis existe en este navegador. */
  supported: boolean;
  /** Hay una voz local en español disponible. */
  hasVoice: boolean;
  voiceLabel: string | null;
  status: SpeechStatus;
  play: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

export interface AccessibilityContextValue {
  preferences: AccessibilityPreferences;
  /** Tema aplicado: claro u oscuro. */
  effectiveTheme: "light" | "dark";
  update: (changes: Partial<AccessibilityPreferences>) => void;
  reset: () => void;
  speech: SpeechControls;
}

export const AccessibilityContext =
  createContext<AccessibilityContextValue | null>(null);
