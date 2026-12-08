import { useCallback, useRef, useState } from "react";
import { useResource } from "../../hooks/useResource";
import {
  listAuditLogs,
  type AuditLogFilters,
} from "../../services/platformService";
import { Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import AuditLogFilterForm from "./AuditLogFilterForm";
import AuditLogItem from "./AuditLogItem";

const PAGE_SIZE = 20;

/** Consulta de solo lectura de la auditoría técnica. */
export default function AuditLog() {
  const [query, setQuery] = useState<{
    filters: AuditLogFilters;
    page: number;
  }>({ filters: {}, page: 1 });
  const { filters, page } = query;
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(
    (token: string) =>
      listAuditLogs(token, {
        ...query.filters,
        page: query.page,
        pageSize: PAGE_SIZE,
      }),
    [query],
  );
  const { data, error, reload } = useResource(
    load,
    "No pudimos cargar la auditoría.",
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
    <Card className="automation-runs" aria-labelledby="audit-log-title">
      <h2 id="audit-log-title">Auditoría</h2>
      <p>
        Registro técnico de accesos y cambios. No incluye contenido privado de
        las personas.
      </p>
      <AuditLogFilterForm
        onApply={(next) => setQuery({ filters: next, page: 1 })}
      />
      <h3 ref={resultsHeading} tabIndex={-1}>
        Eventos registrados
      </h3>
      <p className="phase-muted" role="status">
        {data && `Eventos encontrados: ${data.total}`}
      </p>
      {!data ? (
        <LoadState
          error={error}
          label="Cargando auditoría"
          onRetry={() => void reload()}
        />
      ) : data.items.length ? (
        <ol className="automation-list">
          {data.items.map((entry) => (
            <AuditLogItem key={entry.id} entry={entry} />
          ))}
        </ol>
      ) : (
        <p>
          {Object.values(filters).some(Boolean)
            ? "No hay eventos que coincidan con los filtros."
            : "Todavía no hay eventos de auditoría."}
        </p>
      )}
      <nav
        className="automation-pagination"
        aria-label="Paginación de auditoría"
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
