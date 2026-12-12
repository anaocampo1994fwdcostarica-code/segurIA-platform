import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button } from "../design-system";
import { Spinner } from "../design-system";
import { downloadDocument } from "../../services/insuranceService";
import type {
  ExpedientPage,
  LibraryDocument,
} from "../../types/documentLibrary";
import { usePdfDocument } from "../pdf/usePdfDocument";
import { describePdfError } from "../pdf/pdfErrors";
import PageImage, { type PageSource } from "./PageImage";
import type { Authorized } from "./useDocumentLibrary";
import { documentName, isImage, knownPageCount } from "./libraryFormat";
import { includedCount } from "./pageManifest";

export interface PageActions {
  ensure: (documentId: string, count: number) => void;
  reorder: (documentId: string, from: number, to: number) => void;
  rotate: (
    documentId: string,
    sourcePage: number,
    direction: "left" | "right",
  ) => void;
  toggle: (documentId: string, sourcePage: number) => void;
}

interface EditorProps {
  doc: LibraryDocument;
  pages: ExpedientPage[] | undefined;
  authorized: Authorized;
  active: boolean;
  onActivate: () => void;
  index: number;
  count: number;
  onMoveDocument: (delta: number) => void;
  onDeselect: () => void;
  actions: PageActions;
}

interface ShellProps extends EditorProps {
  source: PageSource | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  numPages: number | null;
}

function useBlobUrl(loadBlob: () => Promise<Blob>) {
  const loader = useRef(loadBlob);
  useEffect(() => {
    loader.current = loadBlob;
  }, [loadBlob]);
  const [state, setState] = useState<{
    url: string | null;
    error: string | null;
  }>({ url: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    void (async () => {
      try {
        const blob = await loader.current();
        if (!active) return;
        url = URL.createObjectURL(blob);
        setState({ url, error: null });
      } catch (error) {
        if (active) setState({ url: null, error: describePdfError(error) });
      }
    })();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState({ url: null, error: null });
    setAttempt((value) => value + 1);
  }, []);
  return { ...state, retry };
}

function EditorShell({
  doc,
  pages,
  active,
  onActivate,
  index,
  count,
  onMoveDocument,
  onDeselect,
  actions,
  source,
  loading,
  error,
  onRetry,
  numPages,
}: ShellProps) {
  const name = documentName(doc);
  const [previewIndex, setPreviewIndex] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const ensure = actions.ensure;
  const known = knownPageCount(doc) ?? numPages;

  useEffect(() => {
    // PDF sin número de páginas en la biblioteca: se toma del propio PDF al abrirse.
    if (known) ensure(doc.id, known);
  }, [ensure, doc.id, known]);

  const total = pages?.length ?? 0;
  const current = Math.min(previewIndex, Math.max(total - 1, 0));
  const currentPage = pages?.[current];
  const included = includedCount(pages);

  return (
    <article
      className={`dl-edit-doc${active ? " dl-edit-doc--active" : ""}`}
      aria-label={`Edición de ${name}`}
    >
      <header className="dl-edit-doc__head">
        <div>
          <h3>{name}</h3>
          <p className="dl-muted">
            {pages
              ? `${included} de ${total} páginas incluidas`
              : "Calculando páginas…"}
          </p>
        </div>
        <div className="dl-edit-doc__tools">
          {count > 1 && (
            <>
              <button
                type="button"
                className="dl-icon-btn"
                onClick={() => onMoveDocument(-1)}
                disabled={index === 0}
                aria-label={`Mover ${name} antes`}
              >
                <span aria-hidden="true">↑</span>
              </button>
              <button
                type="button"
                className="dl-icon-btn"
                onClick={() => onMoveDocument(1)}
                disabled={index === count - 1}
                aria-label={`Mover ${name} después`}
              >
                <span aria-hidden="true">↓</span>
              </button>
            </>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={onDeselect}>
            Quitar de la selección
          </Button>
        </div>
      </header>

      {loading && (
        <p className="dl-muted dl-loading">
          <Spinner label={`Cargando ${name}`} /> Cargando páginas…
        </p>
      )}
      {error && (
        <div className="dl-inline-error">
          <Alert tone="error">{error}</Alert>
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      )}

      {source && pages && currentPage && active && (
        <figure className="dl-preview">
          <div className="dl-preview__stage">
            <PageImage
              source={source}
              page={currentPage.sourcePage}
              target={480}
              rotation={currentPage.rotation}
              alt={`Vista previa de la página ${current + 1} de ${name}`}
            />
          </div>
          <figcaption className="dl-preview__nav">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={current === 0}
              onClick={() => setPreviewIndex(current - 1)}
            >
              Anterior
            </Button>
            <span aria-live="polite">
              Página {current + 1} de {total}
              {!currentPage.included && " (excluida)"}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={current >= total - 1}
              onClick={() => setPreviewIndex(current + 1)}
            >
              Siguiente
            </Button>
          </figcaption>
        </figure>
      )}

      {source && pages && (
        <ol className="dl-pages" aria-label={`Páginas de ${name}`}>
          {pages.map((page, position) => {
            const label = `página ${page.sourcePage}`;
            return (
              // Arrastrar es un atajo para el ratón; subir/bajar con botones lo cubre con teclado.
              <li
                key={page.sourcePage}
                draggable
                className={`dl-page${page.included ? "" : " dl-page--excluded"}${
                  dropTarget === position ? " dl-page--drop" : ""
                }${active && position === current ? " dl-page--current" : ""}`}
                onDragStart={(event) => {
                  dragFrom.current = position;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(position));
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDropTarget(position);
                }}
                onDragLeave={() => setDropTarget(null)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropTarget(null);
                  if (dragFrom.current !== null)
                    actions.reorder(doc.id, dragFrom.current, position);
                  dragFrom.current = null;
                }}
                onDragEnd={() => {
                  dragFrom.current = null;
                  setDropTarget(null);
                }}
              >
                <label className="dl-page__include">
                  <input
                    type="checkbox"
                    checked={page.included}
                    onChange={() => actions.toggle(doc.id, page.sourcePage)}
                    aria-label={`Incluir ${label} de ${name}`}
                  />
                  <span>{position + 1}</span>
                </label>
                <button
                  type="button"
                  className="dl-page__thumb"
                  onClick={() => {
                    onActivate();
                    setPreviewIndex(position);
                  }}
                  aria-label={`Ver ${label} de ${name} en grande`}
                >
                  <PageImage
                    source={source}
                    page={page.sourcePage}
                    target={110}
                    rotation={page.rotation}
                    alt=""
                  />
                </button>
                <span className="dl-muted dl-page__caption">
                  {page.included ? `Pág. ${page.sourcePage}` : "Excluida"}
                  {page.rotation ? ` · ${page.rotation}°` : ""}
                </span>
                <div className="dl-page__tools">
                  <button
                    type="button"
                    className="dl-icon-btn"
                    onClick={() =>
                      actions.reorder(doc.id, position, position - 1)
                    }
                    disabled={position === 0}
                    aria-label={`Subir ${label} de ${name}`}
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    type="button"
                    className="dl-icon-btn"
                    onClick={() =>
                      actions.reorder(doc.id, position, position + 1)
                    }
                    disabled={position === pages.length - 1}
                    aria-label={`Bajar ${label} de ${name}`}
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button
                    type="button"
                    className="dl-icon-btn"
                    onClick={() =>
                      actions.rotate(doc.id, page.sourcePage, "left")
                    }
                    aria-label={`Girar ${label} de ${name} a la izquierda`}
                  >
                    <span aria-hidden="true">↺</span>
                  </button>
                  <button
                    type="button"
                    className="dl-icon-btn"
                    onClick={() =>
                      actions.rotate(doc.id, page.sourcePage, "right")
                    }
                    aria-label={`Girar ${label} de ${name} a la derecha`}
                  >
                    <span aria-hidden="true">↻</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </article>
  );
}

function PdfEditor(props: EditorProps) {
  const { authorized, doc } = props;
  const loadBlob = useCallback(
    () => authorized((token) => downloadDocument(doc.id, token)),
    [authorized, doc.id],
  );
  const { state, retry } = usePdfDocument(loadBlob);
  const source: PageSource | null =
    state.status === "ready" ? { kind: "pdf", session: state.session } : null;
  return (
    <EditorShell
      {...props}
      source={source}
      loading={state.status === "loading"}
      error={state.status === "error" ? state.message : null}
      onRetry={retry}
      numPages={state.status === "ready" ? state.session.numPages : null}
    />
  );
}

function ImageEditor(props: EditorProps) {
  const { authorized, doc } = props;
  const loadBlob = useCallback(
    () => authorized((token) => downloadDocument(doc.id, token)),
    [authorized, doc.id],
  );
  const { url, error, retry } = useBlobUrl(loadBlob);
  return (
    <EditorShell
      {...props}
      source={url ? { kind: "image", url } : null}
      loading={!url && !error}
      error={error}
      onRetry={retry}
      numPages={1}
    />
  );
}

/** Edición de las páginas de un documento: miniaturas, orden, giro, exclusión y vista previa. */
export default function DocumentEditor(props: EditorProps) {
  return isImage(props.doc.mimeType) ? (
    <ImageEditor {...props} />
  ) : (
    <PdfEditor {...props} />
  );
}
