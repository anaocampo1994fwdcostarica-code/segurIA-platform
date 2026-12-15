import { useCallback, useRef, useState } from "react";
import { useResource } from "../../hooks/useResource";
import {
  listIntegrationEvents,
  type IntegrationEventFilters,
} from "../../services/platformService";
import { Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import IntegrationEventFilterForm from "./IntegrationEventFilterForm";
import IntegrationEventItem from "./IntegrationEventItem";

const PAGE_SIZE = 20;

export default function IntegrationEvents() {
  const [query, setQuery] = useState<{
    filters: IntegrationEventFilters;
    page: number;
  }>({ filters: {}, page: 1 });
  const { filters, page } = query;
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(
    (token: string) =>
      listIntegrationEvents(token, {
        ...query.filters,
        page: query.page,
        pageSize: PAGE_SIZE,
      }),
    [query],
  );
  const { data, error, reload } = useResource(
    load,
    "No pudimos cargar los eventos de integraciones.",
  );
  const pages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : null;

  function goTo(next: number) {
    setQuery({ filters, page: next });
    // Los botones se deshabilitan al cargar: el foco pasa a los resultados.
    resultsHeading.current?.focus();
  }

  return (
    <Card
      className="automation-runs"
      aria-labelledby="integration-events-title"
    >
      <h2 id="integration-events-title">Eventos de integraciones</h2>
      <IntegrationEventFilterForm
        onApply={(next) => setQuery({ filters: next, page: 1 })}
      />
      <h3 ref={resultsHeading} tabIndex={-1}>
        Ejecuciones registradas
      </h3>
      <p className="phase-muted" role="status">
        {data && `Ejecuciones encontradas: ${data.total}`}
      </p>
      {!data ? (
        <LoadState
          error={error}
          label="Cargando eventos de integraciones"
          onRetry={() => void reload()}
        />
      ) : data.items.length ? (
        <ol className="automation-list">
          {data.items.map((item) => (
            <IntegrationEventItem key={item.id} event={item} />
          ))}
        </ol>
      ) : (
        <p>
          {Object.values(filters).some(Boolean)
            ? "No hay ejecuciones que coincidan con los filtros."
            : "Todavía no hay ejecuciones registradas."}
        </p>
      )}
      <nav
        className="automation-pagination"
        aria-label="Paginación de integraciones"
      >
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!data || page <= 1}
          onClick={() => goTo(page - 1)}
        >
          Anterior
        </Button>
        <span>
          Página {page}
          {pages !== null && ` de ${pages}`}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={pages === null || page >= pages}
          onClick={() => goTo(page + 1)}
        >
          Siguiente
        </Button>
      </nav>
    </Card>
  );
}
