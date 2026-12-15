import { useState } from "react";
import type { ClaimTracking } from "../../services/claimsService";
import { formatDate } from "../../utils/format";
import StatusBadge from "../design-system/StatusBadge";
import Icon from "../private/Icon";
import ClaimsPagination from "./ClaimsPagination";
import {
  NO_TRACKING_NUMBER,
  PAGE_SIZE,
  badgeTone,
  claimDate,
  moneyOrDash,
  sortClaims,
  type SortDirection,
  type SortKey,
} from "./claimDisplay";
import {
  CARE_TYPE_ICONS,
  claimStatusLabel,
  claimStatusTone,
} from "./claimLabels";

interface Sort {
  key: SortKey | null;
  direction: SortDirection;
}

function SortHeader({
  label,
  column,
  sort,
  onSort,
}: {
  label: string;
  column: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
}) {
  const active = sort.key === column;
  return (
    <th
      scope="col"
      aria-sort={
        active
          ? sort.direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button
        type="button"
        className="claims-sort"
        onClick={() => onSort(column)}
      >
        {label}
        <Icon
          name={
            active && sort.direction === "asc" ? "chevronUp" : "chevronDown"
          }
        />
      </button>
    </th>
  );
}

/** Tabla de reembolsos: orden y paginación en el navegador sobre los datos ya cargados. */
export default function ClaimsTable({
  items,
  selectedId,
  onSelect,
  resetKey,
}: {
  items: ClaimTracking[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Firma de los filtros: la página vuelve a 1 solo cuando cambia, no al recargar. */
  resetKey: string;
}) {
  const [sort, setSort] = useState<Sort>({ key: null, direction: "asc" });
  const [page, setPage] = useState(1);
  // Si cambian los filtros, se vuelve a la primera página.
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setPage(1);
  }

  const sorted = sortClaims(items, sort.key, sort.direction);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = sorted.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  // El seleccionado puede quedar en otra página al ordenar o paginar: se avisa.
  const selectedIndex = selectedId
    ? sorted.findIndex((claim) => claim.id === selectedId)
    : -1;
  const selectedPage =
    selectedIndex >= 0 ? Math.floor(selectedIndex / PAGE_SIZE) + 1 : null;

  function toggleSort(key: SortKey) {
    setSort((previous) => ({
      key,
      direction:
        previous.key === key && previous.direction === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }

  return (
    <div className="claims-table-block">
      <div
        className="claims-table-scroll"
        role="region"
        aria-label="Tabla de reembolsos"
        // Región desplazable: debe poder recorrerse con el teclado en pantallas angostas.
        tabIndex={0}
      >
        <table className="claims-table">
          <caption className="claims-sr">
            Reembolsos registrados. Use el botón con el número de solicitud para
            ver su detalle.
          </caption>
          <thead>
            <tr>
              <SortHeader
                label="Solicitud"
                column="request"
                sort={sort}
                onSort={toggleSort}
              />
              <th scope="col">Servicio</th>
              <SortHeader
                label="Fecha"
                column="date"
                sort={sort}
                onSort={toggleSort}
              />
              <th scope="col" className="claims-table__money">
                Monto solicitado
              </th>
              <th scope="col" className="claims-table__money">
                Monto aprobado
              </th>
              <th scope="col">Estado</th>
              <th scope="col" className="claims-table__arrow">
                <span className="claims-sr">Abrir detalle</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((claim) => {
              const selected = claim.id === selectedId;
              return (
                <tr
                  key={claim.id}
                  data-claim-row={claim.id}
                  data-selected={selected || undefined}
                  onClick={() => onSelect(claim.id)}
                >
                  <th scope="row" className="claims-table__request">
                    <button
                      type="button"
                      className="claims-table__open"
                      aria-current={selected ? "true" : undefined}
                    >
                      {claim.trackingNumber ?? NO_TRACKING_NUMBER}
                    </button>
                  </th>
                  <td>
                    <span className="claims-table__service">
                      <Icon
                        name={CARE_TYPE_ICONS[claim.careType] ?? "care-other"}
                      />
                      {claim.careLabel}
                    </span>
                  </td>
                  <td>{formatDate(claimDate(claim))}</td>
                  <td className="claims-table__money">
                    {moneyOrDash(claim.amountRequested, claim.currency)}
                  </td>
                  <td className="claims-table__money">
                    {moneyOrDash(claim.amountApproved, claim.currency)}
                  </td>
                  <td>
                    <StatusBadge
                      tone={badgeTone(claimStatusTone(claim.status))}
                    >
                      {claimStatusLabel(claim.status)}
                    </StatusBadge>
                  </td>
                  <td className="claims-table__arrow" aria-hidden="true">
                    <Icon name="chevronRight" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selectedPage !== null && selectedPage !== current && (
        <p className="claims-pagination__summary" role="status">
          El reembolso seleccionado está en la página {selectedPage}.
        </p>
      )}
      <ClaimsPagination
        page={current}
        pageCount={pageCount}
        shown={visible.length}
        total={sorted.length}
        onPage={setPage}
      />
    </div>
  );
}
