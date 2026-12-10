import { useCallback, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ROLE_LABELS } from "../../auth/roleHome";
import AuditLog from "../../components/admin/AuditLog";
import AutomationRuns from "../../components/admin/AutomationRuns";
import { describeService } from "../../components/admin/integrationLabels";
import IntegrationEvents from "../../components/admin/IntegrationEvents";
import Integrations from "../../components/admin/Integrations";
import PortalHero from "../../components/dashboard/PortalHero";
import StatCard from "../../components/dashboard/StatCard";
import { Alert, Button, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import AiEngineOverview from "../../components/platform/AiEngineOverview";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as platform from "../../services/platformService";
import { formatDate, formatMoney } from "../../utils/format";

const labels: Record<string, string> = {
  ...ROLE_LABELS,
  active: "Activa",
  suspended: "Suspendida",
  received: "Recibida",
  in_review: "En revisión",
  completed: "Completada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  deletion: "Eliminación de la cuenta",
  access: "Acceso a datos",
  rectification: "Rectificación",
  export: "Exportación",
  consent_revocation: "Revocación de consentimiento",
};

export default function PlatformAdminPage() {
  const load = useCallback(async (token: string) => {
    const [overview, organizations, requests] = await Promise.all([
      platform.getPlatformOverview(token),
      platform.listOrganizations(token),
      platform.listPrivacyRequests(token),
    ]);
    return {
      overview: overview.dashboard,
      organizations: organizations.organizations,
      requests: requests.requests,
    };
  }, []);
  const resource = useResource(load, "No pudimos cargar la administración.");
  const action = useAction();
  const [foundUser, setFoundUser] = useState<
    Awaited<ReturnType<typeof platform.findUser>>["user"] | null
  >(null);
  const [lookupEmail, setLookupEmail] = useState("");
  const [selectedRole, setSelectedRole] = useState<
    "insured" | "insurer_manager"
  >("insured");
  const [organizationId, setOrganizationId] = useState("");
  const data = resource.data;

  async function createOrg(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    if (
      await action.run(
        (token) =>
          platform.createOrganization(token, {
            name: String(input.get("name")),
            legalId: String(input.get("legalId")),
          }),
        "No se pudo crear la organización.",
      )
    ) {
      form.reset();
      await resource.reload();
    }
  }
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await action.run(async (token) => {
      const result = await platform.findUser(token, lookupEmail);
      setFoundUser(result.user);
      return result;
    }, "No se pudo localizar la cuenta.");
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!foundUser) return;
    const role = selectedRole;
    if (role === "insurer_manager" && !organizationId) return;
    const updated = await action.run(
      (token) =>
        platform.assignUserAccess(
          token,
          foundUser.id,
          role,
          role === "insurer_manager" ? organizationId : null,
        ),
      "No se pudo actualizar el acceso.",
    );
    if (updated) {
      setFoundUser(null);
      setLookupEmail("");
      await resource.reload();
    }
  }
  async function setOrganization(id: string, isActive: boolean) {
    if (
      await action.run(
        (token) => platform.updateOrganization(token, id, isActive),
        "No se pudo actualizar la organización.",
      )
    )
      await resource.reload();
  }
  async function transition(
    requestId: string,
    status: "in_review" | "completed" | "rejected",
  ) {
    if (
      await action.run(
        (token) => platform.updatePrivacyRequest(token, requestId, status),
        "No se pudo actualizar la solicitud.",
      )
    )
      await resource.reload();
  }

  if (!data)
    return (
      <div className="phase-page">
        <h1>Administración de la plataforma</h1>
        <LoadState
          error={resource.error}
          label="Cargando indicadores del sistema"
          onRetry={() => void resource.reload()}
        />
      </div>
    );
  const summary = data.overview;
  return (
    <div className="phase-page dashboard-page">
      <PortalHero
        eyebrow="Operación técnica"
        title="Administración del sistema"
        lead="Gestione accesos institucionales y revise indicadores agregados sin consultar contenido privado."
      />
      {(resource.error || action.error) && (
        <Alert tone="error">{resource.error ?? action.error}</Alert>
      )}
      <section className="stat-grid" aria-label="Indicadores de la plataforma">
        <StatCard
          icon="users"
          label="Usuarios"
          value={Object.values(summary.users.byRole).reduce(
            (total, count) => total + count,
            0,
          )}
          hint={Object.entries(summary.users.byRole)
            .map(([key, value]) => `${labels[key] ?? key}: ${value}`)
            .join(" · ")}
        />
        <StatCard
          icon="building"
          label="Organizaciones"
          value={data.organizations.length}
          hint="gestionadas en la plataforma"
        />
        <StatCard
          icon="privacy"
          label="Solicitudes de privacidad"
          value={data.requests.length}
          hint="metadatos de atención"
        />
      </section>
      <div className="dashboard-columns">
        <Card>
          <h2>Configuración del sistema</h2>
          <p className="phase-muted">
            El modo configurado no demuestra que un proveedor funcione; consulte
            Integraciones para ver la evidencia de ejecución.
          </p>
          <dl className="dashboard-list">
            {Object.entries(summary.services).map(([key, value]) => {
              const service = describeService(key, value);
              return (
                <div key={key}>
                  <dt>{service.label}</dt>
                  <dd>{service.value}</dd>
                </div>
              );
            })}
          </dl>
          <p>
            Consumo informativo IA:{" "}
            {formatMoney(summary.aiConsumption.committedUsd, "USD")} /{" "}
            {formatMoney(summary.aiConsumption.budgetLimitUsd, "USD")};{" "}
            {summary.aiConsumption.attempts} intentos contabilizados.
          </p>
          <p>
            Auditoría:{" "}
            {summary.audit.available ? "disponible" : summary.audit.reason}
          </p>
        </Card>
        <Card>
          <h2>Controles de seguridad</h2>
          <ul>
            {summary.security.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>{summary.privacy}</p>
          <Link to="/admin/conocimiento">
            Administrar fuentes globales de Knowledge
          </Link>
        </Card>
      </div>
      <Card id="organizaciones">
        <div className="phase-heading-row">
          <h2>Organizaciones</h2>
          <span>{data.organizations.length} registros</span>
        </div>
        <form
          className="phase-form"
          onSubmit={(event) => void createOrg(event)}
        >
          <label>
            Nombre institucional
            <input name="name" required minLength={2} maxLength={150} />
          </label>
          <label>
            Identificador legal institucional
            <input name="legalId" required maxLength={30} />
          </label>
          <Button type="submit" disabled={action.busy}>
            Registrar organización
          </Button>
        </form>
        <ul className="dashboard-list">
          {data.organizations.map((org) => (
            <li key={org.id}>
              <span>
                <strong>{org.name}</strong>
                <small>{org.isActive ? "Activa" : "Inactiva"}</small>
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={action.busy}
                onClick={() => void setOrganization(org.id, !org.isActive)}
              >
                {org.isActive ? "Desactivar" : "Activar"}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2>Asignación de acceso</h2>
        <p>
          Solo se asignan los roles {ROLE_LABELS.insured} y{" "}
          {ROLE_LABELS.insurer_manager}. El rol {ROLE_LABELS.platform_admin}{" "}
          nunca se concede desde esta interfaz.
        </p>
        <form className="phase-form" onSubmit={(event) => void lookup(event)}>
          <label>
            Correo de la cuenta
            <input
              type="email"
              value={lookupEmail}
              onChange={(event) => setLookupEmail(event.target.value)}
              required
              maxLength={320}
            />
          </label>
          <Button type="submit" variant="secondary" disabled={action.busy}>
            Buscar cuenta
          </Button>
        </form>
        {foundUser && (
          <form className="phase-form" onSubmit={(event) => void assign(event)}>
            <p>
              {foundUser.fullName} · {foundUser.email} ·{" "}
              {labels[foundUser.role] ?? foundUser.role}
            </p>
            <label>
              Rol
              <select
                value={selectedRole}
                onChange={(event) =>
                  setSelectedRole(
                    event.target.value as "insured" | "insurer_manager",
                  )
                }
              >
                <option value="insured">{ROLE_LABELS.insured}</option>
                <option value="insurer_manager">
                  {ROLE_LABELS.insurer_manager}
                </option>
              </select>
            </label>
            {selectedRole === "insurer_manager" && (
              <label>
                Organización
                <select
                  value={organizationId}
                  onChange={(event) => setOrganizationId(event.target.value)}
                  required
                >
                  <option value="">Seleccione organización activa</option>
                  {data.organizations
                    .filter((org) => org.isActive)
                    .map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <Button type="submit" disabled={action.busy}>
              Guardar acceso
            </Button>
          </form>
        )}
      </Card>
      <Card>
        <h2>Solicitudes de privacidad</h2>
        {data.requests.length ? (
          <ul className="dashboard-list">
            {data.requests.map((request) => (
              <li key={request.id}>
                <span>
                  <strong>
                    {labels[request.requestType] ?? request.requestType}
                  </strong>
                  <small>
                    {labels[request.status] ?? request.status} ·{" "}
                    {formatDate(request.createdAt)}
                  </small>
                </span>
                {request.requestType === "deletion" ? (
                  <small className="phase-muted">
                    La ejecuta el propio titular
                  </small>
                ) : null}
                {request.status === "received" &&
                request.requestType !== "deletion" ? (
                  <Button
                    size="sm"
                    onClick={() => void transition(request.id, "in_review")}
                  >
                    Iniciar revisión
                  </Button>
                ) : request.status === "in_review" ? (
                  <span className="phase-inline">
                    {request.requestType !== "deletion" ? (
                      <Button
                        size="sm"
                        onClick={() => void transition(request.id, "completed")}
                      >
                        Completar
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void transition(request.id, "rejected")}
                    >
                      Rechazar
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>No hay solicitudes de privacidad pendientes.</p>
        )}
      </Card>
      <div id="motor-ia">
        <AiEngineOverview />
      </div>
      <Integrations />
      <IntegrationEvents />
      <AutomationRuns />
      <div id="auditoria">
        <AuditLog />
      </div>
      <nav className="dashboard-links" aria-label="Administración">
        <Link to="/admin/conocimiento">Fuentes globales</Link>
      </nav>
    </div>
  );
}
