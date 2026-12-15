import type { LibraryDocument } from "../../types/documentLibrary";
import { documentName, formatSize, typeLabel } from "./libraryFormat";

/** Documentos seleccionados en el orden en que se unirán, con subir, bajar y quitar. */
export default function SelectedDocuments({
  documents,
  onMove,
  onRemove,
}: {
  documents: LibraryDocument[];
  onMove: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <ol className="dl-picked" aria-label="Documentos seleccionados en orden">
      {documents.map((doc, index) => {
        const name = documentName(doc);
        return (
          <li key={doc.id} className="dl-picked__item">
            <span className="dl-picked__order" aria-hidden="true">
              {index + 1}
            </span>
            <div className="dl-picked__body">
              <span className="dl-picked__name">{name}</span>
              <span className="dl-row__meta">
                {typeLabel(doc.mimeType)} · {formatSize(doc.sizeBytes)}
              </span>
              <span className="dl-row__linked">
                <span aria-hidden="true">✓ </span>Seleccionado
              </span>
            </div>
            <div className="dl-picked__tools">
              <button
                type="button"
                className="dl-icon-btn"
                onClick={() => onMove(doc.id, -1)}
                disabled={index === 0}
                aria-label={`Subir ${name}`}
              >
                <span aria-hidden="true">↑</span>
              </button>
              <button
                type="button"
                className="dl-icon-btn"
                onClick={() => onMove(doc.id, 1)}
                disabled={index === documents.length - 1}
                aria-label={`Bajar ${name}`}
              >
                <span aria-hidden="true">↓</span>
              </button>
              <button
                type="button"
                className="dl-icon-btn"
                onClick={() => onRemove(doc.id)}
                aria-label={`Quitar ${name}`}
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
