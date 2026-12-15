import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Alert, Button, FormField } from "../design-system";
import type { LibraryDocument } from "../../types/documentLibrary";
import ReadyPdf, { type PdfHandlers } from "./ReadyPdf";
import SelectedDocuments from "./SelectedDocuments";
import { DEFAULT_PDF_NAME, type Consolidation } from "./useConsolidation";

export const PREPARE_TITLE_ID = "dl-prepare-title";

/** Nombre, unificación y acciones sobre el PDF de la selección actual. */
export default function PreparePanel({
  documents,
  pageTotal,
  consolidation,
  resultDoc,
  onMove,
  onRemove,
  ...handlers
}: PdfHandlers & {
  documents: LibraryDocument[];
  pageTotal: number;
  consolidation: Consolidation;
  /** El PDF generado, con los cambios posteriores de la biblioteca (vínculo, nombre). */
  resultDoc: LibraryDocument | null;
  onMove: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
}) {
  const reasonId = useId();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const readyTitle = useRef<HTMLHeadingElement>(null);
  const focusReady = useRef(false);
  const { stale, busy, error, warning, ready } = consolidation;
  const showForm = !resultDoc || stale || editing;
  const count = documents.length;
  const reason = !ready
    ? "Cargando las páginas… Si un documento no carga, quítelo de la selección."
    : pageTotal === 0
      ? "Incluya al menos una página para unificar."
      : null;

  // Tras unificar, el foco pasa al resultado para que se anuncie y quede a la vista.
  useEffect(() => {
    if (!focusReady.current || showForm || !readyTitle.current) return;
    focusReady.current = false;
    readyTitle.current.focus();
  }, [showForm, resultDoc?.id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason) return;
    focusReady.current = true;
    if (await consolidation.unify(name)) setEditing(false);
    else focusReady.current = false;
  }

  function edit() {
    setEditing(true);
    title.current?.focus();
  }

  return (
    <section className="dl-card dl-prepare" aria-labelledby={PREPARE_TITLE_ID}>
      <h2 id={PREPARE_TITLE_ID} ref={title} tabIndex={-1}>
        Preparar mi documentación
      </h2>

      {stale && (
        <Alert tone="warning">
          La selección, el orden o las páginas cambiaron después de generar el
          PDF. Vuelva a unificar para actualizarlo.
        </Alert>
      )}
      {warning && <Alert tone="warning">{warning}</Alert>}

      {showForm && (
        <>
          <SelectedDocuments
            documents={documents}
            onMove={onMove}
            onRemove={onRemove}
          />
          <p className="dl-muted" role="status">
            {count}{" "}
            {count === 1
              ? "documento seleccionado"
              : "documentos seleccionados"}{" "}
            · Revise el orden de los documentos antes de unificarlos.
          </p>
          <form
            className="dl-prepare__form"
            onSubmit={(event) => void submit(event)}
          >
            <FormField
              label="Nombre del PDF"
              type="text"
              maxLength={116}
              autoComplete="off"
              placeholder="Reembolso_psicologia.pdf"
              hint={`Si lo deja vacío se usará ${DEFAULT_PDF_NAME}.`}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button
              type="submit"
              loading={busy}
              disabled={reason !== null}
              aria-describedby={reason ? reasonId : undefined}
            >
              {resultDoc ? "Volver a unificar" : "Unificar en un solo PDF"}
            </Button>
            {reason && (
              <p id={reasonId} className="dl-muted">
                {reason}
              </p>
            )}
          </form>
          {error && <Alert tone="error">{error}</Alert>}
          {resultDoc && !stale && (
            <button
              type="button"
              className="dl-link-button"
              onClick={() => setEditing(false)}
            >
              Volver al PDF generado
            </button>
          )}
        </>
      )}

      {resultDoc && (!showForm || stale) && (
        <>
          <ReadyPdf
            key={resultDoc.id}
            doc={resultDoc}
            title={stale ? "PDF generado anteriormente" : "Su PDF está listo"}
            headingRef={readyTitle}
            {...handlers}
          />
          {!stale && (
            <button type="button" className="dl-link-button" onClick={edit}>
              Volver a editar
            </button>
          )}
        </>
      )}
    </section>
  );
}
