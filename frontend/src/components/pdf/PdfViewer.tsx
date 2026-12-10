import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button } from "../design-system";
import type { PdfSession } from "./pdfEngine";
import { usePdfDocument } from "./usePdfDocument";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const MAX_FIT = 1.5;
const ZOOM_STEP = 0.25;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface PdfViewerProps {
  /** Obtiene el PDF ya autorizado (p. ej. apiDownload con Bearer). Se vuelve a llamar al reintentar. */
  loadBlob: () => Promise<Blob>;
  title: string;
  filename: string;
  onClose: () => void;
  /** Sustituye la descarga predeterminada (que usa el Blob en memoria). */
  onDownload?: (blob: Blob) => void;
  dialogLabel?: string;
}

function pdfName(filename: string) {
  return filename.toLocaleLowerCase("es-CR").endsWith(".pdf")
    ? filename
    : `${filename}.pdf`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfName(filename);
  link.click();
  URL.revokeObjectURL(url);
}

const clampZoom = (value: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));

/** Página renderizada en <canvas>; se recrea el canvas en cada render para no compartirlo entre tareas. */
function PageCanvas({
  session,
  page,
  scale,
  onRendered,
  onFailed,
}: {
  session: PdfSession;
  page: number;
  scale: number;
  onRendered: () => void;
  onFailed: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const job = session.render(
      page,
      canvas.current,
      scale,
      window.devicePixelRatio || 1,
    );
    job.promise.then(onRendered, onFailed);
    return () => job.cancel();
  }, [session, page, scale, onRendered, onFailed]);
  return (
    <canvas
      ref={canvas}
      className="pdf-viewer__canvas"
      role="img"
      aria-label={`Página ${page} del documento`}
    />
  );
}

export default function PdfViewer({
  loadBlob,
  title,
  filename,
  onClose,
  onDownload,
  dialogLabel,
}: PdfViewerProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { state, retry } = usePdfDocument(loadBlob);
  const [page, setPage] = useState(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [stageWidth, setStageWidth] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [rendering, setRendering] = useState(true);
  const [renderFailed, setRenderFailed] = useState(false);

  const session = state.status === "ready" ? state.session : null;
  const total = session?.numPages ?? 0;

  // Foco inicial en el diálogo y devolución al elemento que lo abrió.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => {
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  // Esc cierra aunque el foco haya salido del diálogo (p. ej. tras iniciar una descarga).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Ancho disponible para «Ajustar al ancho».
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setStageWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [session]);

  // Ancho natural de la página actual (a escala 1).
  useEffect(() => {
    if (!session) return;
    let active = true;
    void session
      .getPageSize(page)
      .then((size) => {
        if (active) setPageWidth(size.width);
      })
      .catch(() => {
        if (active) setRenderFailed(true);
      });
    return () => {
      active = false;
    };
  }, [session, page]);

  const fitScale =
    stageWidth > 0 && pageWidth > 0
      ? Math.min(MAX_FIT, (stageWidth - 24) / pageWidth)
      : 1;
  const scale = zoom === "fit" ? Math.max(0.25, fitScale) : zoom;
  const roundedScale = Math.round(scale * 100) / 100;

  const goTo = useCallback(
    (target: number) => {
      if (!total) return;
      const next = Math.min(total, Math.max(1, target));
      if (next !== page) {
        setPage(next);
        setRendering(true);
        setRenderFailed(false);
        stage.current?.scrollTo?.({ top: 0 });
      }
    },
    [page, total],
  );
  const changeZoom = (delta: number) => {
    setZoom(clampZoom(roundedScale + delta));
    setRendering(true);
  };
  const handleRendered = useCallback(() => setRendering(false), []);
  const handleFailed = useCallback(() => {
    setRendering(false);
    setRenderFailed(true);
  }, []);

  function commitPage() {
    if (pageDraft !== null) {
      const value = Number.parseInt(pageDraft, 10);
      if (Number.isFinite(value)) goTo(value);
      setPageDraft(null);
    }
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "Tab" && dialog.current) {
      const items = [
        ...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ];
      const first = items[0];
      const last = items.at(-1);
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || !session) return;
    switch (event.key) {
      case "ArrowRight":
      case "PageDown":
        event.preventDefault();
        goTo(page + 1);
        break;
      case "ArrowLeft":
      case "PageUp":
        event.preventDefault();
        goTo(page - 1);
        break;
      case "Home":
        event.preventDefault();
        goTo(1);
        break;
      case "End":
        event.preventDefault();
        goTo(total);
        break;
      case "+":
      case "=":
        event.preventDefault();
        changeZoom(ZOOM_STEP);
        break;
      case "-":
        event.preventDefault();
        changeZoom(-ZOOM_STEP);
        break;
      default:
    }
  }

  const ready = state.status === "ready";
  return (
    <div className="pdf-viewer__backdrop">
      <div
        ref={dialog}
        tabIndex={-1}
        className="pdf-viewer"
        role="dialog"
        aria-modal="true"
        aria-label={dialogLabel}
        aria-labelledby={dialogLabel ? undefined : titleId}
        onKeyDown={keyboard}
      >
        <header className="pdf-viewer__header">
          <h2 id={titleId} className="pdf-viewer__title" title={title}>
            {title}
          </h2>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cerrar vista
          </Button>
        </header>
        <div
          className="pdf-viewer__toolbar"
          role="toolbar"
          aria-label="Herramientas del visor"
        >
          <div className="pdf-viewer__group">
            <button
              type="button"
              className="pdf-viewer__tool"
              onClick={() => goTo(page - 1)}
              disabled={!ready || page <= 1}
              aria-label="Página anterior"
            >
              <span aria-hidden="true">‹</span>
            </button>
            <label className="pdf-viewer__page">
              Página
              <input
                type="text"
                inputMode="numeric"
                className="pdf-viewer__page-input"
                value={pageDraft ?? String(page)}
                disabled={!ready}
                aria-label="Número de página"
                onChange={(event) =>
                  setPageDraft(event.target.value.replace(/\D/g, ""))
                }
                onBlur={commitPage}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitPage();
                  }
                }}
                onFocus={(event) => event.currentTarget.select()}
              />
              <span>de {ready ? total : "—"}</span>
            </label>
            <button
              type="button"
              className="pdf-viewer__tool"
              onClick={() => goTo(page + 1)}
              disabled={!ready || page >= total}
              aria-label="Página siguiente"
            >
              <span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="pdf-viewer__group">
            <button
              type="button"
              className="pdf-viewer__tool"
              onClick={() => changeZoom(-ZOOM_STEP)}
              disabled={!ready || roundedScale <= MIN_ZOOM}
              aria-label="Alejar"
            >
              <span aria-hidden="true">−</span>
            </button>
            <span className="pdf-viewer__zoom" aria-live="off">
              {Math.round(roundedScale * 100)} %
            </span>
            <button
              type="button"
              className="pdf-viewer__tool"
              onClick={() => changeZoom(ZOOM_STEP)}
              disabled={!ready || roundedScale >= MAX_ZOOM}
              aria-label="Acercar"
            >
              <span aria-hidden="true">+</span>
            </button>
            <button
              type="button"
              className="pdf-viewer__tool pdf-viewer__tool--text"
              onClick={() => {
                setZoom("fit");
                setRendering(true);
              }}
              disabled={!ready}
              aria-pressed={zoom === "fit"}
            >
              Ajustar al ancho
            </button>
          </div>
          <button
            type="button"
            className="pdf-viewer__tool pdf-viewer__tool--text pdf-viewer__download"
            disabled={!ready}
            onClick={() => {
              if (state.status !== "ready") return;
              if (onDownload) onDownload(state.blob);
              else downloadBlob(state.blob, filename);
            }}
          >
            Descargar PDF
          </button>
        </div>
        <p className="pdf-viewer__sr" aria-live="polite" role="status">
          {ready ? `Página ${page} de ${total}` : ""}
        </p>
        <div
          ref={stage}
          className="pdf-viewer__stage"
          aria-busy={state.status === "loading" || rendering}
        >
          {state.status === "loading" && (
            <div className="pdf-viewer__message" role="status">
              <span className="ds-spinner" aria-hidden="true" />
              Cargando documento…
            </div>
          )}
          {state.status === "error" && (
            <div className="pdf-viewer__message" role="alert">
              <p>{state.message}</p>
              <div className="pdf-viewer__message-actions">
                <Button type="button" onClick={retry}>
                  Reintentar
                </Button>
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cerrar
                </Button>
              </div>
            </div>
          )}
          {session && (
            <div className="pdf-viewer__page-wrap">
              <PageCanvas
                key={`${page}-${roundedScale}`}
                session={session}
                page={page}
                scale={roundedScale}
                onRendered={handleRendered}
                onFailed={handleFailed}
              />
              {rendering && !renderFailed && (
                <p className="pdf-viewer__rendering" role="status">
                  Dibujando página…
                </p>
              )}
              {renderFailed && (
                <p className="pdf-viewer__render-error" role="alert">
                  No pudimos dibujar esta página.{" "}
                  <button
                    type="button"
                    className="pdf-viewer__link"
                    onClick={() => {
                      setRenderFailed(false);
                      setRendering(true);
                      retry();
                    }}
                  >
                    Reintentar
                  </button>
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
