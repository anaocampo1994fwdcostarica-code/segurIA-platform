// Mi cuenta → Seguridad y privacidad. Reúne las opciones de privacidad de los tres roles; la
// eliminación se confirma en /cuenta/eliminar (contraseña y frase), sin pasos adicionales.
import { useEffect, useId, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import type { UserRole } from "../../types/auth";
import { SECURITY_SECTION_ID } from "./securitySection";

const LINK = "ds-button ds-button--secondary ds-button--md";

export default function SecurityPrivacySection({
  role,
  settled = true,
}: {
  role: UserRole;
  /** false mientras carga lo que está encima y puede desplazar la sección. */
  settled?: boolean;
}) {
  const titleId = useId();
  const deletionHelpId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const targeted = useLocation().hash === `#${SECURITY_SECTION_ID}`;

  // Al llegar por el enlace directo, la sección recibe el foco.
  useEffect(() => {
    if (targeted) sectionRef.current?.focus();
  }, [targeted]);
  useEffect(() => {
    if (targeted && settled) sectionRef.current?.scrollIntoView?.();
  }, [targeted, settled]);

  return (
    <section
      id={SECURITY_SECTION_ID}
      ref={sectionRef}
      tabIndex={-1}
      className="auth-account__security"
      aria-labelledby={titleId}
    >
      <h2 id={titleId}>Seguridad y privacidad</h2>
      {/* El Centro de Privacidad solo existe para el asegurado. */}
      {role === "insured" && (
        <>
          <p>Consulte, corrija y exporte sus datos personales.</p>
          <Link className={LINK} to="/asegurado/privacidad">
            Ir al Centro de Privacidad
          </Link>
        </>
      )}
      {role !== "insured" && (
        <details>
          <summary>Derechos sobre sus datos personales</summary>
          <p id={deletionHelpId}>
            La eliminación de la cuenta la ejecuta usted mismo y es
            irreversible. Antes de confirmar con su contraseña verá qué se
            elimina y qué se conserva.
          </p>
          <Link
            className={LINK}
            to="/cuenta/eliminar"
            aria-describedby={deletionHelpId}
          >
            Eliminar mi cuenta
          </Link>
        </details>
      )}
    </section>
  );
}
