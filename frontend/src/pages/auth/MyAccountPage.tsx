import { useEffect, useRef, useState } from "react";
import AccountCard from "../../components/auth/AccountCard";
import { ScreenHeader } from "../../components/design-system";
import Icon from "../../components/private/Icon";
import SecurityPrivacySection from "../../components/auth/SecurityPrivacySection";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import type { AuthenticatedUser } from "../../types/auth";

// Página provisional: solo muestra lo que devuelve GET /api/auth/me. El dashboard
// definitivo llegará en una tarea posterior.
export default function MyAccountPage() {
  const { user: sessionUser, fetchIdentity, logout } = useAuth();
  const [identity, setIdentity] = useState<AuthenticatedUser | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const mounted = useRef(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchIdentity();
      if (mounted.current) setIdentity(data);
    } catch (loadError) {
      // 401/cierre/cambio de sesión: el guardián de rutas se encarga de la navegación.
      if (!mounted.current || loadError instanceof StaleSessionError) return;
      setError(
        describeApiError(
          loadError,
          "No pudimos cargar su información. Intente nuevamente.",
        ),
      );
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una consulta al montar; sin sondeo.
  }, []);

  async function endSession() {
    if (loggingOut) return;
    setLoggingOut(true);
    // El estado local se limpia al instante (el guardián redirige); si el servidor no puede
    // confirmar, la pantalla de inicio de sesión lo informa y ofrece reintentar.
    await logout();
  }

  return (
    <div className="private-portal account-page">
      <ScreenHeader
        title="Mi cuenta"
        description="Consulte sus datos y opciones de seguridad y privacidad."
        icon={<Icon name="account" />}
      />
      <AccountCard
        name={identity?.fullName ?? sessionUser?.fullName ?? ""}
        identity={identity}
        loading={loading}
        error={error}
        loggingOut={loggingOut}
        onRetry={() => void load()}
        onLogout={() => void endSession()}
      >
        {/* Depende solo de la sesión: sigue disponible aunque /me falle. */}
        {sessionUser && (
          <SecurityPrivacySection role={sessionUser.role} settled={!loading} />
        )}
      </AccountCard>
    </div>
  );
}
