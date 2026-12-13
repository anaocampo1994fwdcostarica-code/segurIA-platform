// M12: bandeja de notificaciones y preferencias de correo del asegurado.
// El backend decide el rol y la propiedad; CORS no admite PATCH/PUT, solo GET y POST.
import { apiRequest } from "./api";

export type NotificationType =
  "policy_processed" | "claim_deadline" | "policy_renewal";

export type EmailDeliveryStatus =
  "pending" | "accepted" | "delivered" | "failed" | "not_sent" | "unknown";
export type EmailNotSentReason =
  | "not_requested"
  | "provider_disabled"
  | "simulated"
  | "preference_off"
  | "not_eligible";
export interface NotificationEmailDelivery {
  status: EmailDeliveryStatus;
  reason: EmailNotSentReason | null;
  updatedAt: string | null;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  /** Destino interno del aviso; sin él no se enlaza. */
  href?: string | null;
  emailDelivery?: NotificationEmailDelivery;
}

export interface NotificationPreference {
  type: NotificationType;
  emailEnabled: boolean;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const listNotifications = (token: string) =>
  apiRequest<{ notifications: AppNotification[] }>("/api/notifications", {
    headers: bearer(token),
  });
export const markNotificationRead = (token: string, id: string) =>
  apiRequest<{ notification: AppNotification }>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    { method: "POST", headers: bearer(token) },
  );
export const markAllNotificationsRead = (token: string) =>
  apiRequest<{ updated: number }>("/api/notifications/read-all", {
    method: "POST",
    headers: bearer(token),
  });
export const getNotificationPreferences = (token: string) =>
  apiRequest<{ preferences: NotificationPreference[] }>(
    "/api/notifications/preferences",
    { headers: bearer(token) },
  );
export const setNotificationPreference = (
  token: string,
  preference: NotificationPreference,
) =>
  apiRequest<{ preferences: NotificationPreference[] }>(
    "/api/notifications/preferences",
    { method: "POST", body: preference, headers: bearer(token) },
  );
