import type { ReactNode } from "react";
import { AccessibilityProvider } from "./AccessibilityProvider";
import AccessibilityWidget from "./AccessibilityWidget";
import { useOptionalAccessibility } from "./useAccessibility";

/**
 * Proveedor y botón de accesibilidad, exactamente una vez: si un ancestro ya los aporta
 * (la aplicación completa), solo pasa el contenido.
 */
export default function AccessibilityShell({
  children,
}: {
  children: ReactNode;
}) {
  if (useOptionalAccessibility()) return <>{children}</>;
  return (
    <AccessibilityProvider>
      {children}
      <AccessibilityWidget />
    </AccessibilityProvider>
  );
}
