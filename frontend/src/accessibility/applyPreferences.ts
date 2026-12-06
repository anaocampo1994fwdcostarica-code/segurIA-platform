import type { AccessibilityPreferences } from "./types";

export const A11Y_ATTRIBUTES = [
  "data-a11y-text-size",
  "data-a11y-theme",
  "data-a11y-contrast",
  "data-a11y-color-vision",
  "data-a11y-links",
  "data-a11y-spacing",
  "data-a11y-motion",
  "data-a11y-fit",
] as const;

function setOrRemove(root: HTMLElement, name: string, value: string | null) {
  if (value === null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

/** Con el tamaño ampliado, indica qué anchos "equivalentes en rem" caben (ver accessibility-scale.css). */
function computeFit(root: HTMLElement): string | null {
  const size = Number.parseFloat(window.getComputedStyle(root).fontSize);
  if (!Number.isFinite(size) || size <= 0) return null;
  const width = window.innerWidth / size;
  const flags: string[] = [];
  if (width <= 64) flags.push("lg");
  if (width <= 48) flags.push("md");
  if (width <= 40) flags.push("sm");
  return flags.length > 0 ? flags.join(" ") : null;
}

/**
 * Aplica las preferencias como atributos data-a11y-* y font-size en <html>.
 * Con los valores por defecto no añade nada: la landing queda idéntica a la original.
 */
export function applyPreferences(
  preferences: AccessibilityPreferences,
  effectiveTheme: "light" | "dark",
  root: HTMLElement = document.documentElement,
): void {
  const scaled = preferences.textSize !== 100;
  if (scaled) root.style.fontSize = `${preferences.textSize}%`;
  else root.style.removeProperty("font-size");
  setOrRemove(
    root,
    "data-a11y-text-size",
    scaled ? String(preferences.textSize) : null,
  );
  setOrRemove(root, "data-a11y-fit", scaled ? computeFit(root) : null);
  setOrRemove(
    root,
    "data-a11y-theme",
    effectiveTheme === "dark" ? "dark" : null,
  );
  setOrRemove(
    root,
    "data-a11y-contrast",
    preferences.highContrast ? "high" : null,
  );
  setOrRemove(
    root,
    "data-a11y-color-vision",
    preferences.colorVision === "none" ? null : preferences.colorVision,
  );
  setOrRemove(
    root,
    "data-a11y-links",
    preferences.highlightLinks ? "highlight" : null,
  );
  setOrRemove(
    root,
    "data-a11y-spacing",
    preferences.textSpacing ? "wide" : null,
  );
  setOrRemove(
    root,
    "data-a11y-motion",
    preferences.motion === "reduced" ? "reduced" : null,
  );
}

export function clearAppliedPreferences(
  root: HTMLElement = document.documentElement,
): void {
  root.style.removeProperty("font-size");
  for (const name of A11Y_ATTRIBUTES) root.removeAttribute(name);
}
