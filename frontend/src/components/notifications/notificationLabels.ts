import type {
  EmailDeliveryStatus,
  EmailNotSentReason,
  NotificationEmailDelivery,
  NotificationType,
} from "../../services/notificationService";

export const NOTIFICATION_TYPE_INFO: Record<
  NotificationType,
  { label: string; description: string }
> = {
  policy_processed: {
    label: "Lectura de póliza",
    description: "Cuando termina la lectura de una de sus pólizas.",
  },
  claim_deadline: {
    label: "Plazos de trámites",
    description: "Cuando se acerca un plazo de uno de sus trámites.",
  },
  policy_renewal: {
    label: "Renovación de pólizas",
    description:
      "Cuando una de sus pólizas se acerca a su renovación o vencimiento.",
  },
};

export const NOTIFICATION_TYPES = Object.keys(
  NOTIFICATION_TYPE_INFO,
) as NotificationType[];

export const typeLabel = (type: NotificationType) =>
  NOTIFICATION_TYPE_INFO[type]?.label ?? "Aviso";

export const formatDateTime = (value: string) =>
  new Date(value).toLocaleString("es-CR", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const notificationTitleId = (id: string) => `notification-${id}-title`;

const DELIVERY_STATUS: Record<EmailDeliveryStatus, string> = {
  pending: "Pendiente",
  accepted: "Aceptado por el proveedor (entrega sin confirmar)",
  delivered: "Entrega confirmada",
  failed: "Fallido",
  not_sent: "No enviado",
  unknown: "Estado desconocido",
};
const NOT_SENT_REASONS: Record<EmailNotSentReason, string> = {
  not_requested: "no se solicitó correo para este aviso",
  provider_disabled: "el envío de correo está deshabilitado",
  simulated: "envío simulado, no salió ningún correo real",
  preference_off: "su preferencia de correo está desactivada",
  not_eligible: "la cuenta no cumple las condiciones para recibirlo",
};

/** Nunca se afirma una entrega que el servidor no haya confirmado. */
export function describeEmailDelivery({
  status,
  reason,
}: NotificationEmailDelivery) {
  const label = DELIVERY_STATUS[status] ?? DELIVERY_STATUS.unknown;
  const why =
    status === "not_sent" && reason ? NOT_SENT_REASONS[reason] : undefined;
  return why ? `${label}: ${why}` : label;
}
