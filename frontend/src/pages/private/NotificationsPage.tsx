import EmailPreferences from "../../components/notifications/EmailPreferences";
import NotificationInbox from "../../components/notifications/NotificationInbox";

export default function NotificationsPage() {
  // El <main> lo aporta PrivateLayout.
  return (
    <div className="phase-page dashboard-page">
      <header>
        <p className="phase-muted">Información personal</p>
        <h1>Notificaciones</h1>
        <p>Revise sus avisos y decida cuáles desea recibir por correo.</p>
      </header>
      <NotificationInbox />
      <EmailPreferences />
    </div>
  );
}
