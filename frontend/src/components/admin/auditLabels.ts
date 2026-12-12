import type { AuditAction, AuditOutcome } from "../../services/platformService";

export const actionLabels: Record<AuditAction, string> = {
  "auth.login": "Inicio de sesión",
  "auth.logout": "Cierre de sesión",
  "auth.refresh_reuse": "Reutilización de token de sesión",
  "auth.password_reset.completed": "Contraseña restablecida",
  "auth.registered": "Registro de cuenta",
  "auth.email_verified": "Correo verificado",
  "access.user_updated": "Acceso de usuario actualizado",
  "admin.user_lookup": "Búsqueda de cuenta",
  "organization.created": "Organización creada",
  "organization.status_changed": "Estado de organización modificado",
  "privacy.consent_changed": "Consentimiento modificado",
  "privacy.request_created": "Solicitud de privacidad creada",
  "privacy.request_cancelled": "Solicitud de privacidad cancelada",
  "privacy.request_transitioned": "Solicitud de privacidad actualizada",
  "privacy.exported": "Datos exportados",
  "privacy.rectified": "Datos rectificados",
  "account.deletion.requested": "Baja de cuenta solicitada",
  "account.deletion.reauth_denied": "Baja: contraseña rechazada",
  "account.deletion.failed": "Baja de cuenta fallida",
  "account.deletion.completed": "Baja de cuenta completada",
  "account.deletion.notice": "Aviso de baja de cuenta",
  "catalog.item_created": "Elemento de catálogo creado",
  "catalog.item_updated": "Elemento de catálogo modificado",
  "document.consolidated": "Documento consolidado",
};

export const outcomeLabels: Record<
  AuditOutcome,
  { label: string; tone: "success" | "warning" | "error" }
> = {
  success: { label: "Correcto", tone: "success" },
  denied: { label: "Denegado", tone: "warning" },
  failure: { label: "Fallido", tone: "error" },
};
