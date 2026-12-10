// Encabezado de cada panel: bienvenida personalizada (nombre que entrega la sesión),
// título de la página y datos de contexto.
import type { ReactNode } from "react";
import { useOptionalAuth } from "../../auth/useAuth";

export default function PortalHero({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow?: string;
  title: string;
  lead: string;
  /** Datos de contexto: organización, fecha de actualización, avisos. */
  children?: ReactNode;
}) {
  const name = useOptionalAuth()?.user?.fullName;
  return (
    <header className="portal-hero">
      {eyebrow && <p className="portal-hero__eyebrow">{eyebrow}</p>}
      {name && (
        <p className="portal-hero__greeting">Le damos la bienvenida, {name}</p>
      )}
      <h1>{title}</h1>
      <p className="portal-hero__lead">{lead}</p>
      {children && <div className="portal-hero__meta">{children}</div>}
    </header>
  );
}
