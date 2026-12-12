import { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Button } from "../design-system";
import LoadState from "../intelligence/LoadState";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import * as claimsApi from "../../services/claimsService";
import * as library from "../../services/documentLibraryService";
import { downloadDocument } from "../../services/insuranceService";
import { useResource } from "../../hooks/useResource";
import type { DocCategory, LibraryDocument } from "../../types/documentLibrary";
import ClaimDocumentationPanel from "./ClaimDocumentationPanel";
import DocumentEditor from "./DocumentEditor";
import DocumentList, {
  type ListFilters,
  type RowActions,
} from "./DocumentList";
import ExpedientSteps from "./ExpedientSteps";
import {
  AssociateDialog,
  CategoryDialog,
  ConsolidateDialog,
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
import { useDocumentLibrary } from "./useDocumentLibrary";
import { usePageManifest } from "./usePageManifest";
import { useUploadQueue } from "./useUploadQueue";
import "../claims/claims-center.css";
import "./documents-library.css";

type Dialog =
  | null
  | { kind: "rename" | "category" | "delete"; doc: LibraryDocument }
  | { kind: "associate"; docs: LibraryDocument[] }
  | { kind: "consolidate" };
type Notice = { tone: "success" | "error" | "info"; text: string } | null;

const listMyClaims = (token: string) => claimsApi.listClaims(token);

function newKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
    .slice(6, 8)
    .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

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
  const [busy, setBusy] = useState<"consolidate" | "download" | null>(null);
  const [result, setResult] = useState<{
    doc: LibraryDocument;
    signature: string;
  } | null>(null);
  const [generation, setGeneration] = useState<{
    key: string;
    signature: string;
  } | null>(null);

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
  const manifest = edits.manifestFor(selected);
  const signature = manifest ? JSON.stringify(manifest) : null;
  const canConsolidate =
    selectedDocs.length > 0 && manifest !== null && pageTotal > 0;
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
  async function downloadOne(doc: LibraryDocument) {
    setNotice(null);
    try {
      const blob = await authorized((token) => downloadDocument(doc.id, token));
      saveBlob(blob, downloadName(doc));
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setNotice({
          tone: "error",
          text: describeLibraryError(
            error,
            "No pudimos descargar el documento.",
          ),
        });
    }
  }

  async function associate(docs: LibraryDocument[], claimId: string) {
    const target = claims.find((item) => item.id === claimId) ?? claim;
    let done = 0;
    for (const doc of docs) {
      const message = await attempt(
        (token) => library.associateLibraryDocument(doc.id, { claimId }, token),
        "No pudimos asociar el documento al reembolso.",
        ({ document }) => lib.upsert(document),
      );
      if (message)
        return done
          ? `${message} Se asociaron ${done} de ${docs.length} documentos.`
          : message;
      done += 1;
    }
    setNotice({
      tone: "success",
      text: `Se asoció ${docs.length === 1 ? `«${documentName(docs[0] as LibraryDocument)}»` : `${docs.length} documentos`} al reembolso${target ? ` ${claimLabelOf(target)}` : ""}.`,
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
  };

  // ----- unificar -----
  async function consolidate(name: string): Promise<LibraryDocument | string> {
    if (!manifest || !signature)
      return "Las páginas todavía se están cargando. Inténtelo de nuevo en un momento.";
    if (pageTotal === 0) return "Incluya al menos una página para unificar.";
    // El servidor ignora el manifiesto si la clave ya existe: solo se reutiliza si no cambió.
    const attemptSignature = JSON.stringify([signature, name]);
    const key =
      generation?.signature === attemptSignature ? generation.key : newKey();
    setGeneration({ key, signature: attemptSignature });
    let created: LibraryDocument | null = null;
    const message = await attempt(
      (token) =>
        library.consolidateLibraryDocuments(
          { generationKey: key, name: name || undefined, manifest },
          token,
        ),
      "No pudimos unificar los documentos. Inténtelo de nuevo.",
      ({ document }) => {
        created = document;
      },
      true,
    );
    if (message || !created)
      return message ?? "No pudimos unificar los documentos.";
    const doc: LibraryDocument = created;
    setGeneration(null);
    lib.upsert(doc);
    setResult({ doc, signature });
    return doc;
  }

  async function downloadConsolidated() {
    setNotice(null);
    setBusy("download");
    try {
      let doc: LibraryDocument | null = null;
      if (result && (!canConsolidate || result.signature === signature))
        doc = result.doc;
      else {
        const outcome = await consolidate("");
        if (typeof outcome === "string") {
          setNotice({ tone: "error", text: outcome });
          return;
        }
        doc = outcome;
      }
      const blob = await authorized((token) => downloadDocument(doc.id, token));
      saveBlob(blob, downloadName(doc));
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setNotice({
          tone: "error",
          text: describeLibraryError(
            error,
            "No pudimos descargar el PDF unificado.",
          ),
        });
    } finally {
      setBusy(null);
    }
  }

  const closeDialog = () => setDialog(null);
  const associateTargets = selectedDocs.length
    ? selectedDocs
    : result
      ? [result.doc]
      : [];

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
                setResult((current) =>
                  current?.doc.id === id ? null : current,
                );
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
    return (
      <ConsolidateDialog
        documents={selectedDocs.length}
        pages={pageTotal}
        onClose={closeDialog}
        onSubmit={async (name) => {
          const outcome = await consolidate(name);
          if (typeof outcome === "string") return outcome;
          setNotice({
            tone: "success",
            text: `Se generó «${documentName(outcome)}» y se agregó a su lista.`,
          });
          closeDialog();
          return null;
        }}
      />
    );
  }

  // ----- vista -----
  const showTabs = Boolean(claimParam && claim);
  const libraryHidden = showTabs && tab !== "library";
  return (
    <div className="insurance-page dl-root">
      <header className="dl-header">
        <h1>Mis documentos</h1>
        <p className="dl-lead">
          Organice sus documentos, unifique facturas e informes médicos en un
          solo PDF y prepare la documentación para sus reembolsos.
        </p>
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
        className={`dl-library${selectedDocs.length > 0 ? " dl-library--with-bar" : ""}`}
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

        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

        {result && (
          <section className="dl-card dl-result" aria-label="PDF unificado">
            <div>
              <h2>PDF unificado listo</h2>
              <p>
                <strong>{documentName(result.doc)}</strong>
                {result.doc.pageCount
                  ? ` · ${result.doc.pageCount} páginas`
                  : ""}
              </p>
            </div>
            <div className="dl-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => void downloadOne(result.doc)}
              >
                Descargar el PDF unificado
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setDialog({ kind: "associate", docs: [result.doc] })
                }
              >
                Asociar el PDF unificado
              </Button>
            </div>
          </section>
        )}

        <div className="dl-workspace">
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
                  Se muestran {lib.documents.length} de {lib.total} documentos.
                  Use la búsqueda o los filtros para encontrar los demás.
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

          <section
            className="dl-card dl-editor"
            aria-labelledby="dl-editor-title"
          >
            <h2 id="dl-editor-title">Edición del documento</h2>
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
                {selectedDocs.map((doc, index) => (
                  <DocumentEditor
                    key={doc.id}
                    doc={doc}
                    pages={edits.pages[doc.id]}
                    authorized={authorized}
                    active={doc.id === active}
                    onActivate={() => setActiveRaw(doc.id)}
                    index={index}
                    count={selectedDocs.length}
                    onMoveDocument={(delta) => moveDocument(doc.id, delta)}
                    onDeselect={() => deselect(doc.id)}
                    actions={edits}
                  />
                ))}
              </>
            )}
          </section>
        </div>

        {selectedDocs.length > 0 && (
          <LibraryActionBar
            selectedCount={selectedDocs.length}
            pageTotal={pageTotal}
            canConsolidate={canConsolidate}
            canDownload={canConsolidate || result !== null}
            canAssociate={associateTargets.length > 0}
            busy={busy}
            onConsolidate={() => setDialog({ kind: "consolidate" })}
            onDownload={() => void downloadConsolidated()}
            onAssociate={() =>
              setDialog({ kind: "associate", docs: associateTargets })
            }
          />
        )}
      </div>
      {renderDialog()}
    </div>
  );
}
