// Tarjeta provisional de "Mi cuenta": presenta únicamente lo que devuelve GET /api/auth/me.
import { Alert, Badge, Button, Card } from "../design-system";
import { AuthBrand } from "./AuthParts";
import type { AuthenticatedUser } from "../../types/auth";

const ROLE_LABELS: Record<AuthenticatedUser["role"], string> = {
  insured: "Asegurado",
  insurer_manager: "Gestor de aseguradora",
  platform_admin: "Administrador de la plataforma",
};
const STATUS_LABELS: Record<string, string> = { active: "Activa" };

interface AccountCardProps {
  name: string;
  identity: AuthenticatedUser | null;
  loading: boolean;
  error: string;
  loggingOut: boolean;
  onRetry: () => void;
  onLogout: () => void;
}

export default function AccountCard({
  name,
  identity,
  loading,
  error,
  loggingOut,
  onRetry,
  onLogout,
}: AccountCardProps) {
  return (
    <Card className="auth-card auth-card--consolidated auth-account">
      <AuthBrand />
      <div className="auth-card__heading">
        <h1>{name ? `Bienvenido, ${name}` : "Bienvenido"}</h1>
        <p className="auth-lead">Esta es la información de su cuenta.</p>
      </div>
      {loading && (
        <p role="status" className="auth-lead">
          Cargando su información…
        </p>
      )}
      {error && (
        <div className="auth-functional-error">
          <Alert tone="error">{error}</Alert>
          <Button type="button" variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      )}
      {identity && (
        <dl className="auth-account__list" aria-label="Datos de la cuenta">
          <div>
            <dt>Nombre completo</dt>
            <dd>{identity.fullName}</dd>
          </div>
          <div>
            <dt>Correo electrónico</dt>
            <dd>{identity.email}</dd>
          </div>
          <div>
            <dt>Tipo de cuenta</dt>
            <dd>{ROLE_LABELS[identity.role]}</dd>
          </div>
          <div>
            <dt>Estado</dt>
            <dd>
              <Badge>{STATUS_LABELS[identity.status] ?? "En revisión"}</Badge>
            </dd>
          </div>
        </dl>
      )}
      <Button
        type="button"
        variant="secondary"
        className="auth-register-primary"
        loading={loggingOut}
        onClick={onLogout}
      >
        Cerrar sesión
      </Button>
    </Card>
  );
}
