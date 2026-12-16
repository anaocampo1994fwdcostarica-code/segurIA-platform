import { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Notice, ScreenHeader } from "../design-system";
import LoadState from "../intelligence/LoadState";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import * as claimsApi from "../../services/claimsService";
import * as library from "../../services/documentLibraryService";
import { downloadDocument } from "../../services/insuranceService";
import { useResource } from "../../hooks/useResource";
import type { DocCategory, LibraryDocument } from "../../types/documentLibrary";
import ClaimDocumentationPanel from "./ClaimDocumentationPanel";
import ClaimRequirementsOverview from "./ClaimRequirementsOverview";
import DocumentEditor from "./DocumentEditor";
import EmailPdfDialog from "./EmailPdfDialog";
import PdfViewer from "../pdf/PdfViewer";
import PolicyDocumentsList from "./PolicyDocumentsList";
import PreparePanel, { PREPARE_TITLE_ID } from "./PreparePanel";
import DocumentList, {
  type ListFilters,
  type RowActions,
} from "./DocumentList";
import ExpedientSteps from "./ExpedientSteps";
import {
  AssociateDialog,
  CategoryDialog,
  DeleteDialog,
  RenameDialog,
} from "./LibraryDialogs";
import LibraryActionBar from "./LibraryActionBar";
import UploadZone from "./UploadZone";
import {
  describeLibraryError,
  documentName,
  isImage,
  knownPageCount,
  MAX_FILE_LABEL,
  pdfFilename,
  saveBlob,
} from "./libraryFormat";
import { includedCount } from "./pageManifest";
import { useConsolidation } from "./useConsolidation";
import { useDocumentLibrary } from "./useDocumentLibrary";
import { usePageManifest } from "./usePageManifest";
import { useUploadQueue } from "./useUploadQueue";
import "../claims/claims-center.css";
import "./documents-library.css";

type Dialog =
  | null
  | { kind: "rename" | "category" | "delete"; doc: LibraryDocument }
  | { kind: "associate"; docs: LibraryDocument[] }
  | { kind: "preview" | "email"; doc: LibraryDocument };
type Notice = { tone: "success" | "error" | "info"; text: string } | null;

const listMyClaims = (token: string) => claimsApi.listClaims(token);

function downloadName(doc: LibraryDocument): string {
  if (!isImage(doc.mimeType)) return pdfFilename(documentName(doc));
  const extension = doc.filename.split(".").pop() ?? "jpg";
  const name = documentName(doc);
  return name.toLowerCase().endsWith(`.${extension.toLowerCase()}`)
    ? name
    : `${name}.${extension}`;
}

/** Biblioteca personal del asegurado: cargar, ordenar páginas, unificar y asociar a reembolsos. */
export default function InsuredDocumentLibrary() {
  const { authorized } = useAuth();
  const [params] = useSearchParams();
  const claimParam = params.get("reembolso");

  const loadClaim = useCallback(
    (token: string) => claimsApi.getClaim(token, claimParam ?? ""),
    [claimParam],
  );
  const claimResource = useResource(
    claimParam ? loadClaim : null,
    "No pudimos abrir este reembolso.",
  );
  const claim = claimResource.data?.claim;
  const claimsResource = useResource(
    listMyClaims,
    "No pudimos cargar sus reembolsos.",
  );
  const claims = useMemo(
    () => claimsResource.data?.claims ?? [],
    [claimsResource.data],
  );

  const [filters, setFilters] = useState<ListFilters>({
    q: "",
    category: "",
    claimId: "",
    groupBy: "claim",
  });
  const lib = useDocumentLibrary(authorized, {
    q: filters.q,
    category: filters.category,
    claimId: filters.claimId,
  });
  const edits = usePageManifest();
  const [tab, setTab] = useState<"claim" | "library">("claim");
  const [selected, setSelected] = useState<string[]>([]);
  const [activeRaw, setActiveRaw] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const uploads = useUploadQueue(authorized, lib.upsert);

  const selectedDocs = selected
    .map((id) => lib.known[id])
    .filter((doc): doc is LibraryDocument => Boolean(doc));
  const active = selected.includes(activeRaw ?? "")
    ? activeRaw
    : (selected[0] ?? null);
  const pageTotal = selectedDocs.reduce(
    (sum, doc) => sum + includedCount(edits.pages[doc.id]),
    0,
  );
  const consolidation = useConsolidation({
    authorized,
    manifest: edits.manifestFor(selected),
    selected,
    onCreated: lib.upsert,
  });
  const generated = consolidation.result?.doc;
  const resultDoc = generated ? (lib.known[generated.id] ?? generated) : null;
  const activeClaim = claim
    ? { id: claim.id, label: claimLabelOf(claim) }
    : null;

  function claimLabelOf(item: claimsApi.ClaimTracking) {
    return `${item.trackingNumber ?? item.title} – ${item.careLabel}`;
  }

  function changeFilters(changes: Partial<ListFilters>) {
    setFilters((current) => ({ ...current, ...changes }));
  }

  /** Ejecuta una llamada autenticada; devuelve el mensaje de error o null si salió bien. */
  async function attempt<T>(
    run: (token: string) => Promise<T>,
    fallback: string,
    onOk: (value: T) => void,
    safeToRepeat = false,
  ): Promise<string | null> {
    try {
      const value = await authorized(run, { safeToRepeat });
      onOk(value);
      return null;
    } catch (error) {
      if (error instanceof StaleSessionError)
        return "Su sesión venció. Inténtelo de nuevo.";
      return describeLibraryError(error, fallback);
    }
  }

  // ----- selección -----
  const select = useCallback(
    (doc: LibraryDocument, makeActive: boolean) => {
      const count = knownPageCount(doc);
      if (count) edits.ensure(doc.id, count);
      setSelected((current) =>
        current.includes(doc.id) ? current : [...current, doc.id],
      );
      if (makeActive) setActiveRaw(doc.id);
    },
    [edits],
  );
  const deselect = useCallback((id: string) => {
    setSelected((current) => current.filter((item) => item !== id));
  }, []);
  function moveDocument(id: string, delta: number) {
    setSelected((current) => {
      const index = current.indexOf(id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [
        next[target] as string,
        next[index] as string,
      ];
      return next;
    });
  }

  // ----- acciones por documento -----
  async function download(
    doc: LibraryDocument,
    filename = downloadName(doc),
  ): Promise<string | null> {
    try {
      const blob = await authorized((token) => downloadDocument(doc.id, token));
      saveBlob(blob, filename);
      return null;
    } catch (error) {
      if (error instanceof StaleSessionError)
        return "Su sesión venció. Inténtelo de nuevo.";
      return describeLibraryError(error, "No pudimos descargar el documento.");
    }
  }

  async function downloadOne(doc: LibraryDocument) {
    setNotice(null);
    const message = await download(doc);
    if (message) setNotice({ tone: "error", text: message });
  }

  async function associate(docs: LibraryDocument[], claimId: string) {
    const target = claims.find((item) => item.id === claimId) ?? claim;
    let done = 0;
    const notes = new Set<string>();
    for (const doc of docs) {
      const message = await attempt(
        (token) => library.associateLibraryDocument(doc.id, { claimId }, token),
        "No pudimos asociar el documento al reembolso.",
        ({ document, expedient }) => {
          lib.upsert(document);
          if (expedient === "already_included")
            notes.add(
              " Sus páginas ya estaban en el expediente: no se repiten en el PDF del reembolso.",
            );
          if (expedient === "partial_overlap")
            notes.add(
              " Algunas páginas ya estaban en el expediente y quedarán repetidas: revíselo en el reembolso.",
            );
        },
      );
      if (message)
        return done
          ? `${message} Se asociaron ${done} de ${docs.length} documentos.`
          : message;
      done += 1;
    }
    setNotice({
      tone: "success",
      text: `Se asoció ${docs.length === 1 ? `«${documentName(docs[0] as LibraryDocument)}»` : `${docs.length} documentos`} al reembolso${target ? ` ${claimLabelOf(target)}` : ""}.${[...notes].join("")}`,
    });
    return null;
  }

  async function addToActiveClaim(doc: LibraryDocument) {
    if (!claim) return;
    setNotice(null);
    const message = await associate([doc], claim.id);
    if (message) setNotice({ tone: "error", text: message });
  }

  const rowActions: RowActions = {
    open: (doc) => select(doc, true),
    toggle: (doc) =>
      selected.includes(doc.id) ? deselect(doc.id) : select(doc, true),
    rename: (doc) => setDialog({ kind: "rename", doc }),
    category: (doc) => setDialog({ kind: "category", doc }),
    associate: (doc) => setDialog({ kind: "associate", docs: [doc] }),
    download: (doc) => void downloadOne(doc),
    remove: (doc) => setDialog({ kind: "delete", doc }),
    addToActiveClaim: (doc) => void addToActiveClaim(doc),
    preview: (doc) => setDialog({ kind: "preview", doc }),
    email: (doc) => setDialog({ kind: "email", doc }),
  };

  const closeDialog = () => setDialog(null);

  function renderDialog() {
    if (!dialog) return null;
    if (dialog.kind === "rename")
      return (
        <RenameDialog
          current={documentName(dialog.doc)}
          onClose={closeDialog}
          onSubmit={(name) =>
            attempt(
              (token) =>
                library.updateLibraryDocument(
                  dialog.doc.id,
                  { displayName: name },
                  token,
                ),
              "No pudimos renombrar el documento.",
              ({ document }) => {
                lib.upsert(document);
                setNotice({ tone: "success", text: "Documento renombrado." });
                closeDialog();
              },
              true,
            )
          }
        />
      );
    if (dialog.kind === "category")
      return (
        <CategoryDialog
          current={dialog.doc.docCategory}
          onClose={closeDialog}
          onSubmit={(category: DocCategory | null) =>
            attempt(
              (token) =>
                library.updateLibraryDocument(
                  dialog.doc.id,
                  { docCategory: category },
                  token,
                ),
              "No pudimos cambiar la categoría.",
              ({ document }) => {
                lib.upsert(document);
                setNotice({ tone: "success", text: "Categoría actualizada." });
                closeDialog();
              },
              true,
            )
          }
        />
      );
    if (dialog.kind === "delete")
      return (
        <DeleteDialog
          name={documentName(dialog.doc)}
          onClose={closeDialog}
          onSubmit={() =>
            attempt(
              (token) => library.deleteLibraryDocument(dialog.doc.id, token),
              "No pudimos eliminar el documento.",
              () => {
                const id = dialog.doc.id;
                lib.remove(id);
                deselect(id);
                edits.forget(id);
                consolidation.forget(id);
                setNotice({ tone: "success", text: "Documento eliminado." });
                closeDialog();
              },
            )
          }
        />
      );
    if (dialog.kind === "associate")
      return (
        <AssociateDialog
          names={dialog.docs.map(documentName)}
          claims={claims}
          defaultClaimId={claim?.id ?? ""}
          onClose={closeDialog}
          onSubmit={async (claimId) => {
            const message = await associate(dialog.docs, claimId);
            if (!message) closeDialog();
            return message;
          }}
        />
      );
    if (dialog.kind === "email")
      return (
        <EmailPdfDialog
          doc={dialog.doc}
          onDownload={(filename) => download(dialog.doc, filename)}
          onClose={closeDialog}
        />
      );
    return (
      <PdfViewer
        title={documentName(dialog.doc)}
        filename={downloadName(dialog.doc)}
        loadBlob={() =>
          authorized((token) => downloadDocument(dialog.doc.id, token))
        }
        onDownload={(blob) => saveBlob(blob, downloadName(dialog.doc))}
        onClose={closeDialog}
      />
    );
  }

  // ----- vista -----
  const showTabs = Boolean(claimParam && claim);
  const libraryHidden = showTabs && tab !== "library";
  return (
    <div className="insurance-page dl-root">
      <header className="dl-header">
        <ScreenHeader
          title="Mis documentos"
          description="Una sus facturas e informes médicos en un solo PDF, revíselo y descárguelo. Asociarlo a un reembolso es opcional."
          icon="▧"
        />
        <p className="dl-note">
          Formatos permitidos: PDF, JPG, JPEG y PNG. Máximo {MAX_FILE_LABEL} por
          archivo.
        </p>
        {claim && (
          <Link
            className="dl-back"
            to={`/asegurado/reembolsos?reembolso=${encodeURIComponent(claim.id)}`}
          >
            Volver al reembolso: {claimLabelOf(claim)}
          </Link>
        )}
      </header>

      {claimParam && !claim && (
        <ClaimDocumentationPanel
          claim={undefined}
          failed={Boolean(claimResource.error)}
          authorized={authorized}
        />
      )}
      {showTabs && (
        <div className="dl-tabs" role="tablist" aria-label="Secciones">
          {(
            [
              ["claim", "Documentación del reembolso"],
              ["library", "Mis documentos"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`dl-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`dl-panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
              className="dl-tab"
              onClick={() => setTab(key)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                  event.preventDefault();
                  const next = key === "claim" ? "library" : "claim";
                  setTab(next);
                  document.getElementById(`dl-tab-${next}`)?.focus();
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {showTabs && (
        <div
          role="tabpanel"
          id="dl-panel-claim"
          aria-labelledby="dl-tab-claim"
          hidden={tab !== "claim"}
        >
          <ClaimDocumentationPanel
            claim={claim}
            failed={false}
            authorized={authorized}
          />
        </div>
      )}

      <div
        className="dl-library"
        role={showTabs ? "tabpanel" : undefined}
        id="dl-panel-library"
        aria-labelledby={showTabs ? "dl-tab-library" : undefined}
        hidden={libraryHidden}
      >
        <div className="dl-top">
          <UploadZone
            items={uploads.items}
            running={uploads.running}
            onAdd={uploads.add}
            onRename={uploads.rename}
            onRemove={uploads.remove}
            onStart={() => void uploads.start(uploads.items)}
            onClearFinished={uploads.clearFinished}
          />
          <ExpedientSteps />
        </div>

        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

        <div className="dl-workspace">
          <div className="dl-list-column">
            <PolicyDocumentsList />
            {lib.documents === null ? (
              <section className="dl-card dl-list" aria-label="Mis documentos">
                <LoadState
                  error={lib.error}
                  label="Cargando documentos"
                  onRetry={() => void lib.reload()}
                />
              </section>
            ) : (
              <>
                {lib.error && (
                  <Alert tone="error">
                    {lib.error}{" "}
                    <button
                      type="button"
                      className="dl-link-button"
                      onClick={() => void lib.reload()}
                    >
                      Reintentar
                    </button>
                  </Alert>
                )}
                {lib.total > lib.documents.length && (
                  <Alert tone="warning">
                    Se muestran {lib.documents.length} de {lib.total}{" "}
                    documentos. Use la búsqueda o los filtros para encontrar los
                    demás.
                  </Alert>
                )}
                <DocumentList
                  documents={lib.documents}
                  filters={filters}
                  onFilters={changeFilters}
                  claims={claims}
                  selected={selected}
                  activeId={active}
                  activeClaim={activeClaim}
                  actions={rowActions}
                  onSelectGroup={(docs, on) =>
                    docs.forEach((doc) =>
                      on ? select(doc, false) : deselect(doc.id),
                    )
                  }
                  onDownloadGroup={(docs) =>
                    void docs.reduce(
                      (chain, doc) => chain.then(() => downloadOne(doc)),
                      Promise.resolve(),
                    )
                  }
                />
              </>
            )}
            {selectedDocs.length > 0 && (!resultDoc || consolidation.stale) && (
              <LibraryActionBar
                selectedCount={selectedDocs.length}
                pageTotal={pageTotal}
                targetId={PREPARE_TITLE_ID}
              />
            )}
          </div>

          <div className="dl-side">
            {selectedDocs.length > 0 && (
              <PreparePanel
                documents={selectedDocs}
                pageTotal={pageTotal}
                consolidation={consolidation}
                resultDoc={resultDoc}
                onMove={moveDocument}
                onRemove={deselect}
                onPreview={(doc) => setDialog({ kind: "preview", doc })}
                onDownload={(doc) => download(doc)}
                onEmail={(doc) => setDialog({ kind: "email", doc })}
                onAssociate={(doc) =>
                  setDialog({ kind: "associate", docs: [doc] })
                }
              />
            )}
            <section
              className="dl-card dl-editor"
              aria-labelledby="dl-editor-title"
            >
              <h2 id="dl-editor-title">Edición de páginas</h2>
              {selectedDocs.length === 0 ? (
                <p className="dl-empty">
                  Seleccione uno o más documentos para ver sus páginas,
                  ordenarlas, girarlas o excluirlas. Sus originales no se
                  modifican.
                </p>
              ) : (
                <>
                  <p className="dl-muted">
                    Los cambios solo se aplican al PDF unificado; el original
                    queda intacto.
                  </p>
                  {selectedDocs.map((doc) => (
                    <DocumentEditor
                      key={doc.id}
                      doc={doc}
                      pages={edits.pages[doc.id]}
                      authorized={authorized}
                      active={doc.id === active}
                      onActivate={() => setActiveRaw(doc.id)}
                      actions={edits}
                    />
                  ))}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
      <ClaimRequirementsOverview />
      {renderDialog()}
    </div>
  );
}
