import Icon from "../private/Icon";

/** «Mostrando X de Y solicitudes» con anterior/siguiente y la página actual. */
export default function ClaimsPagination({
  page,
  pageCount,
  shown,
  total,
  onPage,
}: {
  page: number;
  pageCount: number;
  shown: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="claims-pagination" aria-label="Paginación de reembolsos">
      <p className="claims-pagination__summary" role="status">
        Mostrando {shown} de {total} {total === 1 ? "solicitud" : "solicitudes"}
      </p>
      <div className="claims-pagination__controls">
        <button
          type="button"
          className="claims-pagination__button"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <Icon name="chevronLeft" />
        </button>
        <span
          className="claims-pagination__current"
          aria-current="page"
          aria-label={`Página ${page} de ${pageCount}`}
        >
          {page}
        </span>
        <button
          type="button"
          className="claims-pagination__button"
          aria-label="Página siguiente"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          <Icon name="chevronRight" />
        </button>
      </div>
    </nav>
  );
}
