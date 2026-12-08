import type { NotificationType } from "../../services/notificationService";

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
