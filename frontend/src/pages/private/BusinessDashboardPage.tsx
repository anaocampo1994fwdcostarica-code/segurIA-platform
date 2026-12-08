import { useCallback } from "react";
import { Link } from "react-router-dom";
import { Alert, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useResource } from "../../hooks/useResource";
import { getBusinessDashboard } from "../../services/businessService";

export default function BusinessDashboardPage() {
  const load = useCallback((token: string) => getBusinessDashboard(token), []);
  const resource = useResource(
    load,
    "No pudimos cargar el portal de su organización.",
  );
  const data = resource.data?.dashboard;
  if (!data)
    return (
      <main className="phase-page">
        <h1>SegurIA Business</h1>
        <LoadState
          error={resource.error}
          label="Cargando información institucional"
          onRetry={() => void resource.reload()}
        />
      </main>
    );
  return (
    <main className="phase-page dashboard-page">
      <header>
        <p className="phase-muted">Portal institucional</p>
        <h1>{data.organization?.name ?? "SegurIA Business"}</h1>
        <p>
          Gestione información institucional de su organización. Las pólizas
          personales y datos privados no están disponibles en este portal.
        </p>
      </header>
      {resource.error && <Alert tone="error">{resource.error}</Alert>}
      <section className="dashboard-metrics">
        <Card>
          <span>Productos institucionales</span>
          <strong>{data.products.active}</strong>
          <small>activos de {data.products.total}</small>
        </Card>
        <Card>
          <span>Proveedores</span>
          <strong>{data.providers.active}</strong>
          <small>activos de {data.providers.total}</small>
        </Card>
        <Card>
          <span>Artículos de Knowledge</span>
          <strong>{data.knowledge.published}</strong>
          <small>publicados de {data.knowledge.total}</small>
        </Card>
      </section>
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
            <p>Aún no hay productos institucionales.</p>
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
            <p>No hay proveedores institucionales registrados.</p>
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
      <nav className="dashboard-links" aria-label="Módulos institucionales">
        <Link to="/aseguradora/productos">Productos y condiciones</Link>
        <Link to="/aseguradora/proveedores">Proveedores y contactos</Link>
        <Link to="/aseguradora/conocimiento">Guías y Knowledge</Link>
        <Link to="/aseguradora/documentos">Documentos institucionales</Link>
      </nav>
    </main>
  );
}
