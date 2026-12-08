// Pantalla final de la baja. Es pública y lee el resultado de la memoria del coordinador:
// al recargar ya no hay datos y no se afirma nada.
import { useEffect, useRef } from "react";
import { Card } from "../../components/design-system";
import {
  AuthBrand,
  AuthShell,
  BackLink,
  StatusIcon,
} from "../../components/auth/AuthParts";
import { useAuth } from "../../auth/useAuth";
import type { AccountDeletion, DeletionNotice } from "../../types/auth";

const NOTICES: Record<DeletionNotice, string> = {
  sent: "Enviamos un correo de confirmación.",
  simulated:
    "El correo está en modo simulado: no se envió ningún mensaje real.",
  disabled: "El correo está deshabilitado: no se envió ningún mensaje.",
  not_sent: "No se envió el correo de confirmación.",
};

function content(result: AccountDeletion | null | undefined) {
  if (!result)
    return {
      title: "Sin información de una baja reciente",
      detail: "No hay ningún resultado que mostrar en esta pestaña.",
    };
  if (result.status === "pending")
    return {
      title: "Solicitud registrada",
      detail:
        "Su solicitud quedó registrada y se completará. Cerramos su sesión en este dispositivo.",
    };
  return {
    title: "Su cuenta fue eliminada",
    detail: [
      "Cerramos su sesión en este dispositivo.",
      result.notice && NOTICES[result.notice],
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export default function AccountDeletedPage() {
  const { accountDeletion } = useAuth();
  const { title, detail } = content(accountDeletion);
  const heading = useRef<HTMLHeadingElement>(null);
  // Se llega por redirección: el foco anuncia el resultado.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <AuthShell>
      <Card className="auth-card auth-card--centered auth-card--consolidated">
        <AuthBrand />
        {accountDeletion && (
          <StatusIcon
            kind={accountDeletion.status === "pending" ? "mail" : "success"}
          />
        )}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <p className="auth-lead">{detail}</p>
        <BackLink to="/">Volver al inicio</BackLink>
      </Card>
    </AuthShell>
  );
}
