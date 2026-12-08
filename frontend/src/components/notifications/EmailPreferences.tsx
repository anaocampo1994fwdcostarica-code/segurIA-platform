import { useState } from "react";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import {
  getNotificationPreferences,
  setNotificationPreference,
  type NotificationType,
} from "../../services/notificationService";
import { Alert, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import {
  NOTIFICATION_TYPE_INFO,
  NOTIFICATION_TYPES,
  typeLabel,
} from "./notificationLabels";

/** Preferencias de correo: apagadas mientras el servidor no indique lo contrario. */
export default function EmailPreferences() {
  const resource = useResource(
    getNotificationPreferences,
    "No pudimos cargar sus preferencias de correo.",
  );
  const action = useAction();
  const [announcement, setAnnouncement] = useState("");
  const preferences = resource.data?.preferences;

  async function toggle(type: NotificationType, emailEnabled: boolean) {
    if (action.busy) return;
    setAnnouncement(`Guardando la preferencia de ${typeLabel(type)}…`);
    const saved = await action.run(
      (token) => setNotificationPreference(token, { type, emailEnabled }),
      "No se pudo guardar la preferencia. No se aplicó el cambio.",
      (result) => {
        resource.setData(result);
        setAnnouncement(
          `Preferencia guardada: correo de ${typeLabel(type)} ${emailEnabled ? "activado" : "desactivado"}.`,
        );
      },
    );
    if (!saved) setAnnouncement("");
  }

  return (
    <Card aria-labelledby="preferences-title">
      <h2 id="preferences-title">Preferencias de correo</h2>
      <Alert
        tone="warning"
        title="El correo puede estar deshabilitado en este entorno"
      >
        Su preferencia queda guardada y los avisos siempre aparecen en la
        aplicación; cada aviso indica si el correo se envió. Los avisos nunca
        incluyen datos de salud, montos ni números de póliza.
      </Alert>
      {!preferences ? (
        <LoadState
          error={resource.error}
          label="Cargando preferencias"
          onRetry={() => void resource.reload()}
        />
      ) : (
        <fieldset className="notification-preferences">
          <legend>Avisos que desea recibir por correo</legend>
          {NOTIFICATION_TYPES.map((type) => (
            <div key={type}>
              <label className="ai-check">
                <input
                  type="checkbox"
                  checked={preferences.some(
                    (item) => item.type === type && item.emailEnabled,
                  )}
                  aria-disabled={action.busy}
                  aria-describedby={`preference-${type}-description`}
                  onChange={(event) => void toggle(type, event.target.checked)}
                />
                <span>{NOTIFICATION_TYPE_INFO[type].label}</span>
              </label>
              <small
                className="phase-muted"
                id={`preference-${type}-description`}
              >
                {NOTIFICATION_TYPE_INFO[type].description}
              </small>
            </div>
          ))}
        </fieldset>
      )}
      {action.error && <Alert tone="error">{action.error}</Alert>}
      <p className="phase-muted" role="status">
        {announcement}
      </p>
    </Card>
  );
}
