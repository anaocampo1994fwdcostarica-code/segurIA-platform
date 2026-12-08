// Guardián de rol (tarea 1.6). Se anida SIEMPRE dentro de RequireAuth, que ya confirmó la
// sesión. Solo decide la navegación: el backend vuelve a autorizar cada petición.
import { Link, Navigate, Outlet } from "react-router-dom";
import { Card } from "../components/design-system";
import { AuthBrand } from "../components/auth/AuthParts";
import type { UserRole } from "../types/auth";
import { roleHome } from "./roleHome";
import { useAuth } from "./useAuth";

export function ForbiddenPage({ home }: { home: string }) {
  // Siempre se muestra dentro del portal privado, que ya tiene su <main>: aquí no se anida otro.
  return (
    <div className="auth-preview auth-functional">
      <section className="auth-preview__content">
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <h1>Acceso no autorizado</h1>
          <p className="auth-lead" role="alert">
            Su cuenta no tiene permisos para ver esta sección.
          </p>
          <Link
            className="ds-button ds-button--primary ds-button--md"
            to={home}
          >
            Ir a mi inicio
          </Link>
        </Card>
      </section>
    </div>
  );
}

export default function RequireRole({ roles }: { roles: readonly UserRole[] }) {
  const { user } = useAuth();
  // Sin usuario no hay rol que comprobar: denegación por defecto (RequireAuth redirige antes).
  if (!user) return <Navigate to="/iniciar-sesion" replace />;
  if (!roles.includes(user.role))
    return <ForbiddenPage home={roleHome(user.role)} />;
  return <Outlet />;
}

/** /inicio: lleva a cada persona al portal de su rol. */
export function RoleHomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={roleHome(user?.role)} replace />;
}
