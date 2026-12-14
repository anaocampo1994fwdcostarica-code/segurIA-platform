import { Link } from "react-router-dom";
import EmptyState from "../../components/dashboard/EmptyState";
import ModuleTiles, {
  type ModuleTile,
} from "../../components/dashboard/ModuleTiles";
import PortalHero from "../../components/dashboard/PortalHero";
import StatCard from "../../components/dashboard/StatCard";
import { Alert, Button, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import Icon from "../../components/private/Icon";
import { useResource } from "../../hooks/useResource";
import { ApiError } from "../../services/api";
import { getBusinessDashboard } from "../../services/businessService";

const modules: readonly ModuleTile[] = [
  {
    to: "/aseguradora/productos",
    label: "Productos y condiciones",
    icon: "product",
    description: "Catálogo institucional y sus condiciones.",
  },
  {
    to: "/aseguradora/proveedores",
    label: "Proveedores y contactos",
    icon: "providers",
    description: "Directorio de su organización y sus fuentes.",
  },
  {
    to: "/aseguradora/conocimiento",
    label: "Guías y Knowledge",
    icon: "knowledge",
    description: "Artículos y fuentes institucionales.",
  },
  {
    to: "/aseguradora/documentos",
    label: "Documentos institucionales",
    icon: "document",
    description: "Documentos de su organización.",
  },
];

/** El backend responde 403 si la cuenta no tiene una aseguradora activa. */
async function loadDashboard(token: string) {
  try {
    return await getBusinessDashboard(token);
  } catch (error) {
    if (error instanceof ApiError && error.code === "ORGANIZATION_REQUIRED")
      return { dashboard: null };
    throw error;
  }
}

export default function BusinessDashboardPage() {
  const resource = useResource(
    loadDashboard,
    "No pudimos cargar el portal de su organización.",
  );
  const data = resource.data?.dashboard;
  if (resource.data && !data)
    return (
      <div className="phase-page dashboard-page">
        <PortalHero
          eyebrow="SegurIA Business · Portal institucional"
          title="SegurIA Business"
          lead="La gestión institucional requiere una aseguradora activa asociada a su cuenta."
        />
        <Alert tone="warning">
          Su cuenta no está asociada a una aseguradora activa. Contacte al
          Administrador de plataforma.
        </Alert>
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void resource.reload()}
          >
            Volver a comprobar
          </Button>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="phase-page">
        <h1>SegurIA Business</h1>
        <LoadState
          error={resource.error}
          label="Cargando información institucional"
          onRetry={() => void resource.reload()}
        />
      </div>
    );
  return (
    <div className="phase-page dashboard-page">
      <PortalHero
        eyebrow="SegurIA Business · Portal institucional"
        title={data.organization?.name ?? "SegurIA Business"}
        lead="Gestione información institucional de su organización. Las pólizas personales y datos privados no están disponibles en este portal."
      >
        {data.organization?.isActive && (
          <span className="portal-hero__chip">
            <Icon name="building" />
            Organización activa
          </span>
        )}
      </PortalHero>
      {resource.error && <Alert tone="error">{resource.error}</Alert>}
      <section
        id="reportes"
        className="stat-grid"
        aria-label="Indicadores institucionales"
      >
        <StatCard
          icon="product"
          label="Productos institucionales"
          value={data.products.active}
          hint={`activos de ${data.products.total}`}
          to="/aseguradora/productos"
          linkLabel="Ver catálogo"
        />
        <StatCard
          icon="providers"
          label="Proveedores"
          value={data.providers.active}
          hint={`activos de ${data.providers.total}`}
          to="/aseguradora/proveedores"
          linkLabel="Ver directorio"
        />
        <StatCard
          icon="knowledge"
          label="Artículos de Knowledge"
          value={data.knowledge.published}
          hint={`publicados de ${data.knowledge.total}`}
          to="/aseguradora/conocimiento"
          linkLabel="Ver artículos"
        />
      </section>
      <h2 className="dashboard-section">Gestión institucional</h2>
      <ModuleTiles label="Módulos institucionales" tiles={modules} />
      <Card>
        <h2>Estadísticas agregadas</h2>
        {data.statistics.available ? (
          <div className="dashboard-metrics">
            <p>
              Titulares del grupo:{" "}
              <strong>{data.statistics.insuredCount}</strong>
            </p>
            <p>
              Pólizas registradas:{" "}
              <strong>{data.statistics.policyCount}</strong>
            </p>
          </div>
        ) : (
          <p>
            {data.statistics.reason} Se requiere un mínimo de{" "}
            {data.statistics.minimumCohort} titulares.
          </p>
        )}
      </Card>
      <div className="dashboard-columns">
        <Card>
          <div className="phase-heading-row">
            <h2>Productos institucionales</h2>
            <Link to="/aseguradora/productos">Administrar productos</Link>
          </div>
          {data.products.items.length ? (
            <ul className="dashboard-list">
              {data.products.items.map((product) => (
                <li key={product.id}>
                  <strong>{product.name}</strong>
                  <span>
                    {policyTypeLabel(product.policyType)} ·{" "}
                    {product.isActive ? "Activo" : "Inactivo"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="product"
              message="Aún no hay productos institucionales."
            />
          )}
        </Card>
        <Card>
          <div className="phase-heading-row">
            <h2>Red de proveedores</h2>
            <Link to="/aseguradora/proveedores">Administrar proveedores</Link>
          </div>
          {data.providers.items.length ? (
            <ul className="dashboard-list">
              {data.providers.items.map((provider) => (
                <li key={provider.id}>
                  <strong>{provider.name}</strong>
                  <span>
                    {policyTypeLabel(provider.category)} ·{" "}
                    {provider.source.name}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="providers"
              message="No hay proveedores institucionales registrados."
            />
          )}
        </Card>
      </div>
      <Card>
        <h2>Knowledge institucional</h2>
        <p>
          {data.knowledge.published} artículos publicados y{" "}
          {data.knowledge.total - data.knowledge.published} borradores o
          versiones no publicadas.
        </p>
        <Link to="/aseguradora/conocimiento">Gestionar fuentes y guías</Link>
      </Card>
      <Alert tone="info">{data.privacy}</Alert>
    </div>
  );
}
