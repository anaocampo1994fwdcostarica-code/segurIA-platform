// Protección de rutas privadas (solo experiencia de usuario: la autorización real es del
// backend). No renderiza contenido privado mientras no haya una sesión confirmada.
import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Button, Card, Spinner } from "../components/design-system";
import { AuthBrand, AuthShell } from "../components/auth/AuthParts";
import { useAuth } from "./useAuth";

export default function RequireAuth() {
  const { status, restore, retryAfterSeconds, accountDeletion } = useAuth();
  const location = useLocation();

  // Solo aquí (ruta privada) se intenta restaurar la sesión; nunca en páginas públicas.
  useEffect(() => {
    if (status === "initializing") void restore();
  }, [status, restore]);

  if (status === "initializing")
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <div aria-live="polite" className="auth-loading">
            <Spinner label="Verificando su sesión" />
            <p className="auth-lead">Verificando su sesión…</p>
          </div>
        </Card>
      </AuthShell>
    );

  if (status === "unavailable")
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <h1>Servicio no disponible</h1>
          <p className="auth-lead" role="alert">
            No pudimos confirmar su sesión en este momento. Su información no se
            muestra hasta confirmarla.
            {retryAfterSeconds ? " Espere un momento antes de reintentar." : ""}
          </p>
          <Button
            type="button"
            className="auth-register-primary"
            onClick={() => void restore()}
          >
            Reintentar
          </Button>
        </Card>
      </AuthShell>
    );

  if (status === "authenticated") return <Outlet />;

  // Tras la baja, la pantalla final prevalece sobre el inicio de sesión.
  if (accountDeletion) return <Navigate to="/cuenta-eliminada" replace />;

  // unauthenticated o uncertain: el destino queda solo como estado interno del router.
  return (
    <Navigate
      to="/iniciar-sesion"
      replace
      state={{ from: `${location.pathname}${location.search}` }}
    />
  );
}
