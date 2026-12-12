import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ClaimTracking } from "../../services/claimsService";
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  type DocCategory,
  type LibraryDocument,
} from "../../types/documentLibrary";
import { groupDocuments, type GroupBy } from "./libraryGroups";
import ActionMenu, { type MenuAction } from "./ActionMenu";
import {
  claimLabel,
  claimRefLabel,
  documentMeta,
  documentName,
  formatDate,
  isConsolidatedDoc,
  typeLabel,
  versionLabel,
} from "./libraryFormat";

export type { GroupBy };

export interface ListFilters {
  q: string;
  category: DocCategory | "";
  claimId: string;
  groupBy: GroupBy;
}

export interface RowActions {
  open: (doc: LibraryDocument) => void;
  toggle: (doc: LibraryDocument) => void;
  rename: (doc: LibraryDocument) => void;
  category: (doc: LibraryDocument) => void;
  associate: (doc: LibraryDocument) => void;
  download: (doc: LibraryDocument) => void;
  remove: (doc: LibraryDocument) => void;
  addToActiveClaim: (doc: LibraryDocument) => void;
  preview: (doc: LibraryDocument) => void;
  email: (doc: LibraryDocument) => void;
}

const countText = (count: number) =>
  `${count} ${count === 1 ? "documento" : "documentos"}`;

function DocIcon({ doc }: { doc: LibraryDocument }) {
  const kind = doc.isConsolidated
    ? "consolidado"
    : doc.mimeType === "application/pdf"
      ? "pdf"
      : "image";
  return (
    <span className={`dl-icon dl-icon--${kind}`} aria-hidden="true">
      {kind === "consolidado" ? "UNI" : typeLabel(doc.mimeType)}
    </span>
  );
}

function DocumentRow({
  doc,
  selected,
  active,
  activeClaim,
  actions,
}: {
  doc: LibraryDocument;
  selected: boolean;
  active: boolean;
  activeClaim: { id: string; label: string } | null;
  actions: RowActions;
}) {
  const name = documentName(doc);
  const linked = activeClaim
    ? doc.claims.some((claim) => claim.id === activeClaim.id)
    : false;
  const consolidated = isConsolidatedDoc(doc);
  const version = consolidated ? versionLabel(doc) : null;
  const menu: MenuAction[] = [
    ...(consolidated
      ? [
          { label: "Previsualizar PDF", onSelect: () => actions.preview(doc) },
          { label: "Enviar por correo", onSelect: () => actions.email(doc) },
        ]
      : []),
    { label: "Renombrar", onSelect: () => actions.rename(doc) },
    { label: "Cambiar categoría", onSelect: () => actions.category(doc) },
    { label: "Asociar a un reembolso", onSelect: () => actions.associate(doc) },
    { label: "Descargar", onSelect: () => actions.download(doc) },
    { label: "Eliminar", danger: true, onSelect: () => actions.remove(doc) },
  ];
  return (
    <li
      className={`dl-row${selected ? " dl-row--selected" : ""}${active ? " dl-row--active" : ""}`}
    >
      <input
        type="checkbox"
        className="dl-row__check"
        checked={selected}
        onChange={() => actions.toggle(doc)}
        aria-label={`Seleccionar ${name}`}
      />
      <DocIcon doc={doc} />
      <div className="dl-row__body">
        <button
          type="button"
          className="dl-row__name"
          onClick={() => actions.open(doc)}
          aria-label={`Abrir ${name}`}
        >
          {name}
        </button>
        <span className="dl-row__meta">
          {documentMeta(doc)} · {formatDate(doc.createdAt)}
        </span>
        <span className="dl-row__tags">
          {version && <span className="dl-tag">{version}</span>}
          {doc.docCategory && !consolidated && (
            <span className="dl-tag">
              {DOC_CATEGORY_LABELS[doc.docCategory]}
            </span>
          )}
          {consolidated && doc.claims.length === 1 && doc.claims[0] && (
            <span className="dl-tag">
              Reembolso: {claimRefLabel(doc.claims[0])}
            </span>
          )}
          {doc.claims.length > 1 && (
            <span className="dl-tag">{doc.claims.length} reembolsos</span>
          )}
        </span>
        {activeClaim &&
          (linked ? (
            <span className="dl-row__linked">En este reembolso</span>
          ) : (
            <button
              type="button"
              className="dl-link-button"
              onClick={() => actions.addToActiveClaim(doc)}
              aria-label={`Agregar ${name} a este reembolso`}
            >
              Agregar a este reembolso
            </button>
          ))}
      </div>
      <ActionMenu label={`Acciones de ${name}`} actions={menu} />
    </li>
  );
}

export default function DocumentList({
  documents,
  filters,
  onFilters,
  claims,
  selected,
  activeId,
  activeClaim,
  actions,
  onSelectGroup,
  onDownloadGroup,
}: {
  documents: LibraryDocument[];
  filters: ListFilters;
  onFilters: (changes: Partial<ListFilters>) => void;
  claims: ClaimTracking[];
  selected: string[];
  activeId: string | null;
  activeClaim: { id: string; label: string } | null;
  actions: RowActions;
  onSelectGroup: (docs: LibraryDocument[], select: boolean) => void;
  onDownloadGroup: (docs: LibraryDocument[]) => void;
}) {
  const uid = useId();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const groups = useMemo(
    () => groupDocuments(documents, filters.groupBy),
    [documents, filters.groupBy],
  );
  const selectedSet = new Set(selected);
  const filtering = Boolean(filters.q || filters.category || filters.claimId);

  return (
    <section className="dl-card dl-list" aria-labelledby={`${uid}-title`}>
      <p className="dl-panel-title" id={`${uid}-title`}>
        Mis documentos
      </p>
      <div className="dl-filters">
        <div className="dl-field dl-field--wide">
          <label htmlFor={`${uid}-q`}>Buscar por nombre</label>
          <input
            id={`${uid}-q`}
            type="search"
            value={filters.q}
            maxLength={80}
            placeholder="Nombre del documento"
            onChange={(event) => onFilters({ q: event.target.value })}
          />
        </div>
        <div className="dl-field">
          <label htmlFor={`${uid}-cat`}>Categoría</label>
          <select
            id={`${uid}-cat`}
            value={filters.category}
            onChange={(event) =>
              onFilters({ category: event.target.value as DocCategory | "" })
            }
          >
            <option value="">Todas</option>
            {DOC_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {DOC_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
        <div className="dl-field">
          <label htmlFor={`${uid}-claim`}>Trámite</label>
          <select
            id={`${uid}-claim`}
            value={filters.claimId}
            onChange={(event) => onFilters({ claimId: event.target.value })}
          >
            <option value="">Todos</option>
            {claims.map((claim) => (
              <option key={claim.id} value={claim.id}>
                {claimLabel(claim)}
              </option>
            ))}
          </select>
        </div>
        <div className="dl-field">
          <label htmlFor={`${uid}-group`}>Agrupar por</label>
          <select
            id={`${uid}-group`}
            value={filters.groupBy}
            onChange={(event) =>
              onFilters({ groupBy: event.target.value as GroupBy })
            }
          >
            <option value="claim">Trámite</option>
            <option value="category">Categoría</option>
          </select>
        </div>
      </div>

      {documents.length === 0 ? (
        <p className="dl-empty">
          {filtering
            ? "Ningún documento coincide con la búsqueda o los filtros."
            : "Aún no hay documentos. Cargue su primer archivo."}
        </p>
      ) : (
        <div className="dl-groups">
          {groups.map((group) => {
            const isCollapsed = collapsed[group.key] === true;
            const allSelected = group.documents.every((doc) =>
              selectedSet.has(doc.id),
            );
            const panelId = `${uid}-${group.key.replace(/[^a-z0-9-]/gi, "")}`;
            const menu: MenuAction[] = [
              {
                label: allSelected
                  ? "Quitar la selección del grupo"
                  : "Seleccionar todo el grupo",
                onSelect: () => onSelectGroup(group.documents, !allSelected),
              },
              {
                label: "Descargar los documentos del grupo",
                onSelect: () => onDownloadGroup(group.documents),
              },
            ];
            return (
              <section key={group.key} className="dl-group">
                <header className="dl-group__head">
                  <button
                    type="button"
                    className="dl-group__toggle"
                    aria-expanded={!isCollapsed}
                    aria-controls={panelId}
                    onClick={() =>
                      setCollapsed((current) => ({
                        ...current,
                        [group.key]: !isCollapsed,
                      }))
                    }
                  >
                    <span aria-hidden="true" className="dl-group__chevron">
                      {isCollapsed ? "▸" : "▾"}
                    </span>
                    <span className="dl-group__label">{group.label}</span>
                    <span className="dl-group__count">
                      {countText(group.documents.length)}
                    </span>
                  </button>
                  {group.claimId && (
                    <Link
                      className="dl-group__link"
                      to={`/asegurado/reembolsos?reembolso=${encodeURIComponent(group.claimId)}`}
                    >
                      Ver reembolso
                    </Link>
                  )}
                  <ActionMenu
                    label={`Acciones del grupo ${group.label}`}
                    actions={menu}
                  />
                </header>
                <ul id={panelId} className="dl-rows" hidden={isCollapsed}>
                  {group.documents.map((doc) => (
                    <DocumentRow
                      key={doc.id}
                      doc={doc}
                      selected={selectedSet.has(doc.id)}
                      active={activeId === doc.id}
                      activeClaim={activeClaim}
                      actions={actions}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
