import { useEffect, useRef } from "react";
import { Button } from "../design-system";

/** Barra inferior fija con el resumen de la selección y las acciones de unificar y asociar. */
export default function LibraryActionBar({
  selectedCount,
  pageTotal,
  canConsolidate,
  canDownload,
  canAssociate,
  busy,
  onConsolidate,
  onDownload,
  onAssociate,
}: {
  selectedCount: number;
  pageTotal: number;
  canConsolidate: boolean;
  canDownload: boolean;
  canAssociate: boolean;
  busy: "consolidate" | "download" | null;
  onConsolidate: () => void;
  onDownload: () => void;
  onAssociate: () => void;
}) {
  const working = busy !== null;
  const bar = useRef<HTMLDivElement>(null);
  // El contenido reserva el alto real de la barra para que nunca tape el final de la página.
  useEffect(() => {
    const element = bar.current;
    const host = element?.parentElement;
    if (!element || !host) return;
    const publish = () =>
      host.style.setProperty("--dl-bar-h", `${element.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      host.style.removeProperty("--dl-bar-h");
    };
  }, []);
  return (
    <div
      ref={bar}
      className="dl-bar"
      role="region"
      aria-label="Acciones sobre los documentos seleccionados"
    >
      <p className="dl-bar__summary" aria-live="polite">
        <strong>
          {selectedCount}{" "}
          {selectedCount === 1
            ? "documento seleccionado"
            : "documentos seleccionados"}
        </strong>
        <span>
          {" "}
          · Total: {pageTotal} {pageTotal === 1 ? "página" : "páginas"}
          <span className="dl-bar__hint"> (solo páginas incluidas)</span>
        </span>
      </p>
      <div className="dl-bar__actions">
        <Button
          type="button"
          onClick={onConsolidate}
          disabled={!canConsolidate || working}
          loading={busy === "consolidate"}
        >
          Unificar en un solo PDF
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onDownload}
          disabled={!canDownload || working}
          loading={busy === "download"}
        >
          Descargar PDF consolidado
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onAssociate}
          disabled={!canAssociate || working}
        >
          Asociar a un reembolso
        </Button>
      </div>
    </div>
  );
}
