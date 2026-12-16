// Protección de rutas privadas (solo experiencia de usuario: la autorización real es del
// backend). No renderiza contenido privado mientras no haya una sesión confirmada.
import { useEffect, useRef, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Button, Card, Spinner } from "../components/design-system";
import { AuthBrand, AuthShell } from "../components/auth/AuthParts";
import { useAuth } from "./useAuth";

/** Reintentos automáticos tras un «espere»: con límite, para no insistir sin fin. */
const MAX_AUTO_RETRIES = 4;
const clampWait = (seconds: number) => Math.min(Math.max(seconds, 2), 120);

/**
 * El servicio no pudo confirmar la sesión (429, 503…). No es «no hay sesión»: no se cierra nada. Si el servidor
 * dijo cuánto esperar (429), se reintenta solo con esa espera y con tope; sin ese dato el reintento es manual.
 * Lo decide la pantalla: el coordinador de sesión no usa temporizadores. Al desmontarse, el contador se reinicia.
 */
function UnavailableScreen() {
  const { restore, retryAfterSeconds } = useAuth();
  const [attempts, setAttempts] = useState(0);
  const retrying = useRef(false);
  const waiting = Boolean(retryAfterSeconds) && attempts < MAX_AUTO_RETRIES;

  useEffect(() => {
    if (!retryAfterSeconds || attempts >= MAX_AUTO_RETRIES) return undefined;
    const timer = setTimeout(
      () => {
        if (retrying.current) return;
        retrying.current = true;
        setAttempts((count) => count + 1);
        void restore().finally(() => {
          retrying.current = false;
        });
      },
      clampWait(retryAfterSeconds) * 1000,
    );
    return () => clearTimeout(timer);
  }, [retryAfterSeconds, attempts, restore]);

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
        {waiting && (
          <p className="auth-lead" role="status">
            Reintentaremos automáticamente en unos segundos; su sesión no se
            cierra.
          </p>
        )}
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
}

export default function RequireAuth() {
  const { status, restore, accountDeletion } = useAuth();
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

  if (status === "unavailable") return <UnavailableScreen />;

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
