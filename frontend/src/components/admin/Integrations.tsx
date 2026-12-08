import { useResource } from "../../hooks/useResource";
import { listIntegrations } from "../../services/platformService";
import { Alert, Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import IntegrationCard from "./IntegrationCard";

/** RF-26: estado según la evidencia registrada. Solo lectura. */
export default function Integrations() {
  const { data, error, reload } = useResource(
    listIntegrations,
    "No pudimos cargar las integraciones.",
  );
  return (
    <Card className="automation-runs" aria-labelledby="integrations-title">
      <div className="phase-heading-row">
        <h2 id="integrations-title">Integraciones</h2>
        {data && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void reload()}
          >
            Actualizar estado
          </Button>
        )}
      </div>
      <p>
        El estado se basa en las ejecuciones registradas: esta consulta no hace
        llamadas a ningún proveedor. En correo, «éxito» significa que el
        proveedor aceptó el mensaje, no que fue entregado.
      </p>
      {data && error && <Alert tone="error">{error}</Alert>}
      {!data ? (
        <LoadState
          error={error}
          label="Cargando integraciones"
          onRetry={() => void reload()}
        />
      ) : data.integrations.length ? (
        <ul className="automation-list">
          {data.integrations.map((item) => (
            <IntegrationCard key={item.service} item={item} />
          ))}
        </ul>
      ) : (
        <p>No hay integraciones para mostrar.</p>
      )}
    </Card>
  );
}
