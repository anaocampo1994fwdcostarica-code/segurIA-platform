import { useContext } from "react";
import {
  AccessibilityContext,
  type AccessibilityContextValue,
} from "./AccessibilityContext";

/** Preferencias de accesibilidad; exige un AccessibilityProvider ancestro. */
export function useAccessibility(): AccessibilityContextValue {
  const value = useContext(AccessibilityContext);
  if (!value) {
    throw new Error(
      "useAccessibility debe usarse dentro de un AccessibilityProvider",
    );
  }
  return value;
}

/** Variante tolerante: devuelve null si no hay proveedor (componentes reutilizables). */
export function useOptionalAccessibility(): AccessibilityContextValue | null {
  return useContext(AccessibilityContext);
}
