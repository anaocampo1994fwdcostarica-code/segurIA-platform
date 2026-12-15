// Sincronía entre la campanita, el menú y la bandeja sin compartir estado.
import { useEffect } from "react";
import { useAuth } from "../../auth/useAuth";
import {
  markNotificationRead,
  type AppNotification,
} from "../../services/notificationService";

const CHANGED = "seguria-notifications-changed";
type Source = "bell" | "inbox" | "link";

export const announceNotificationsChanged = (source: Source) =>
  window.dispatchEvent(new CustomEvent<Source>(CHANGED, { detail: source }));

/** `own` evita que quien ya actualizó sus datos vuelva a consultarlos. */
export function useNotificationsChanged(
  reload: () => Promise<unknown>,
  own?: Source,
) {
  useEffect(() => {
    const refresh = (event: Event) => {
      if (!own || (event as CustomEvent<Source>).detail !== own) void reload();
    };
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [reload, own]);
}

/** Al abrir un aviso se marca como leído; si falla, simplemente sigue sin leer. */
export function useOpenNotification() {
  const { authorized } = useAuth();
  return ({ id, readAt }: AppNotification) => {
    if (readAt) return;
    void authorized((token) => markNotificationRead(token, id), {
      safeToRepeat: false,
    })
      .then(() => announceNotificationsChanged("link"))
      .catch(() => undefined);
  };
}
