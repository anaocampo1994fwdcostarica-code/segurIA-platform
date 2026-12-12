import { useState, type Ref } from "react";
import { Alert, Button } from "../design-system";
import type { LibraryDocument } from "../../types/documentLibrary";
import { claimRefLabel, documentName, versionLabel } from "./libraryFormat";

export interface PdfHandlers {
  onPreview: (doc: LibraryDocument) => void;
  /** Devuelve el mensaje de error o null si la descarga comenzó. */
  onDownload: (doc: LibraryDocument) => Promise<string | null>;
  onEmail: (doc: LibraryDocument) => void;
  onAssociate: (doc: LibraryDocument) => void;
}

/** PDF generado y sus cuatro acciones; asociarlo a un reembolso es opcional. */
export default function ReadyPdf({
  doc,
  title,
  headingRef,
  onPreview,
  onDownload,
  onEmail,
  onAssociate,
}: PdfHandlers & {
  doc: LibraryDocument;
  title: string;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const details = [
    doc.pageCount
      ? `${doc.pageCount} ${doc.pageCount === 1 ? "página" : "páginas"}`
      : null,
    versionLabel(doc),
  ].filter(Boolean);

  async function download() {
    setDownloading(true);
    setError(null);
    setError(await onDownload(doc));
    setDownloading(false);
  }

  return (
    <div className="dl-ready">
      <h3 ref={headingRef} tabIndex={-1}>
        {title}
      </h3>
      <p className="dl-ready__name">
        <strong>{documentName(doc)}</strong>
        {details.length > 0 && ` · ${details.join(" · ")}`}
      </p>
      {doc.claims.length > 0 && (
        <p className="dl-muted">
          Asociado a: {doc.claims.map(claimRefLabel).join(", ")}
        </p>
      )}
      <div
        className="dl-ready__actions"
        role="group"
        aria-label="Acciones del PDF"
      >
        <Button
          type="button"
          variant="secondary"
          onClick={() => onPreview(doc)}
        >
          Previsualizar PDF
        </Button>
        <Button
          type="button"
          loading={downloading}
          onClick={() => void download()}
        >
          Descargar PDF
        </Button>
        <Button type="button" variant="secondary" onClick={() => onEmail(doc)}>
          Enviar por correo
        </Button>
        <Button type="button" variant="ghost" onClick={() => onAssociate(doc)}>
          Asociar a un reembolso (opcional)
        </Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
