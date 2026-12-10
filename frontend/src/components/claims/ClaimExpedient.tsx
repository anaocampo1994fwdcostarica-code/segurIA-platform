import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthContextValue } from "../../auth/useAuth";
import { Button, Alert } from "../design-system";
import PdfViewer from "../pdf/PdfViewer";
import LoadState from "../intelligence/LoadState";
import { listCatalog } from "../../services/catalogService";
import * as claims from "../../services/claimsService";
import { downloadDocument } from "../../services/insuranceService";
import { listDocuments } from "../../services/insuranceService";
import { ApiError } from "../../services/api";
import { describeApiError } from "../../services/apiErrors";
import { formatFileSize, MAX_PDF_BYTES } from "../pdf/pdfFile";
import { useResource } from "../../hooks/useResource";
import "../../styles/claims-expedient.css";

const ACCEPTED = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_BATCH_BYTES = 30 * 1024 * 1024;
type Authorized = AuthContextValue["authorized"];

// Textos propios para los errores al componer el PDF; nunca se muestra el del servidor.
const COMPOSE_ERRORS: Record<string, string> = {
  EXPEDIENT_TOO_LARGE:
    "El PDF consolidado supera 15 MB. Retire o reduzca documentos.",
  INVALID_EXPEDIENT_SOURCE:
    "No se pudo procesar uno de los documentos seleccionados.",
};

function describeComposeError(error: unknown, fallback: string) {
  const code = error instanceof ApiError ? error.code : null;
  return (code && COMPOSE_ERRORS[code]) || describeApiError(error, fallback);
}

function formatType(mimeType: string) {
  return mimeType === "application/pdf"
    ? "PDF"
    : mimeType === "image/png"
      ? "PNG"
      : "JPG";
}

function fileMime(file: File) {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return extension === "png"
    ? "image/png"
    : extension === "pdf"
      ? "application/pdf"
      : "image/jpeg";
}

function useObjectUrl(blob: Blob | null) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

export default function ClaimExpedient({
  claimId,
  authorized,
}: {
  claimId: string;
  authorized: Authorized;
}) {
  const load = useCallback(
    (token: string) => claims.listClaimExpedient(claimId, token),
    [claimId],
  );
  const loadTypes = useCallback(
    (token: string) => listCatalog(token, "document_type"),
    [],
  );
  const resource = useResource(load, "No pudimos cargar el expediente.");
  const typeResource = useResource(
    loadTypes,
    "No pudimos cargar las categorías documentales.",
  );
  const expedient = resource.data?.expedient;
  const types = typeResource.data?.items ?? [];
  const defaultType =
    types.find((item) => item.code === "other")?.id ?? types[0]?.id ?? "";
  const input = useRef<HTMLInputElement>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Array<{ file: File; typeId: string }>>(
    [],
  );
  const [pageStates, setPageStates] = useState<
    Record<string, claims.ExpedientPage[]>
  >({});
  const [documentOrder, setDocumentOrder] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    blob: Blob;
    filename: string;
    mimeType: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [replacementFor, setReplacementFor] =
    useState<claims.ExpedientDocument | null>(null);
  const [savedDocumentId, setSavedDocumentId] = useState("");
  const [savedDocumentTypeId, setSavedDocumentTypeId] = useState("");
  const [savedDocuments, setSavedDocuments] = useState<
    Awaited<ReturnType<typeof listDocuments>>["documents"]
  >([]);
  const [savedDocumentsLoaded, setSavedDocumentsLoaded] = useState(false);
  const [generation, setGeneration] = useState<{
    key: string;
    signature: string;
  } | null>(null);
  const previewUrl = useObjectUrl(preview?.blob ?? null);

  useEffect(() => {
    if (!expedient) return;
    const priorPages = new Map<string, claims.ExpedientPage[]>();
    const latest = expedient.versions[0]?.manifest;
    latest?.documents.forEach((item) =>
      priorPages.set(item.documentId, item.pages),
    );
    // Sincroniza el recurso asíncrono con estado editable de páginas ya cargado desde la API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageStates((previous) => {
      const next = { ...previous };
      for (const doc of expedient.documents) {
        if (next[doc.id]) continue;
        const count = doc.pageCount ?? 0;
        const oldPages = priorPages.get(doc.id);
        next[doc.id] = Array.from({ length: count }, (_, index) => {
          const saved = oldPages?.find((page) => page.sourcePage === index + 1);
          const page = saved ?? {
            sourcePage: index + 1,
            position: index,
            included: true,
            rotation: 0 as const,
          };
          // Un documento retirado o sustituido no vuelve a entrar por una versión anterior.
          return { ...page, included: doc.included && page.included };
        }).sort((a, b) => a.position - b.position);
      }
      return next;
    });
    // El orden guardado en el servidor manda.
    setDocumentOrder(expedient.documents.map((doc) => doc.id));
  }, [expedient]);

  function addFiles(files: FileList | File[]) {
    const candidates = Array.from(files);
    if (!candidates.length) return;
    if (candidates.length + pending.length > 2) {
      setError(
        "Puede agregar hasta 2 archivos por carga. Envíe el grupo y luego agregue más.",
      );
      return;
    }
    const size =
      candidates.reduce((sum, file) => sum + file.size, 0) +
      pending.reduce((sum, item) => sum + item.file.size, 0);
    if (size > MAX_BATCH_BYTES) {
      setError("La carga conjunta no puede superar 30 MB.");
      return;
    }
    const unsupported = candidates.find((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase();
      return (
        !ACCEPTED.has(file.type) &&
        !["pdf", "jpg", "jpeg", "png"].includes(extension ?? "")
      );
    });
    if (unsupported) {
      setError(
        "Use archivos PDF, JPG, JPEG o PNG. HEIC todavía no está habilitado.",
      );
      return;
    }
    if (candidates.some((file) => file.size > MAX_PDF_BYTES)) {
      setError("Cada archivo debe pesar hasta 15 MB.");
      return;
    }
    setError(null);
    setPending((current) => [
      ...current,
      ...candidates.map((file) => ({ file, typeId: defaultType })),
    ]);
  }

  // Un archivo elegido antes de que cargue el catálogo queda sin categoría: usa la predeterminada.
  const typeIdOf = (item: { typeId: string }) => item.typeId || defaultType;

  async function uploadPending() {
    if (!pending.length || pending.some((item) => !typeIdOf(item)) || busy)
      return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await authorized(
        (token) =>
          claims.uploadClaimExpedientFiles(
            claimId,
            pending.map((item) => item.file),
            pending.map(typeIdOf),
            token,
          ),
        { safeToRepeat: false },
      );
      setPending([]);
      await resource.reload();
      setStatus("Los originales se guardaron en el expediente.");
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos guardar los documentos."));
    } finally {
      setBusy(false);
    }
  }

  async function loadSavedDocuments() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authorized((token) => listDocuments(token));
      setSavedDocuments(
        result.documents.filter(
          (doc) =>
            ["application/pdf", "image/jpeg", "image/png"].includes(
              doc.mimeType,
            ) && ["ready", "needs_review"].includes(doc.status),
        ),
      );
      setSavedDocumentsLoaded(true);
    } catch (cause) {
      setError(
        describeApiError(cause, "No pudimos cargar sus documentos guardados."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function attachSavedDocument() {
    if (!savedDocumentId || !savedDocumentTypeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await authorized((token) =>
        claims.attachClaimDocument(
          claimId,
          savedDocumentId,
          savedDocumentTypeId,
        )(token),
      );
      await resource.reload();
      setSavedDocumentId("");
      setStatus(
        "El documento guardado se vinculó al trámite; el original se conserva.",
      );
    } catch (cause) {
      setError(
        describeApiError(cause, "No pudimos vincular el documento guardado."),
      );
      await resource.reload();
    } finally {
      setBusy(false);
    }
  }

  async function updateDocument(
    documentId: string,
    changes: {
      position?: number;
      includedInExpedient?: boolean;
      documentTypeItemId?: string | null;
    },
  ) {
    setBusy(true);
    setError(null);
    try {
      const result = await authorized(
        (token) =>
          claims.updateClaimExpedientDocument(
            claimId,
            documentId,
            changes,
            token,
          ),
        { safeToRepeat: false },
      );
      resource.setData(result);
      if (changes.includedInExpedient !== undefined) {
        setPageStates((current) => ({
          ...current,
          [documentId]: (current[documentId] ?? []).map((page) => ({
            ...page,
            included: changes.includedInExpedient!,
          })),
        }));
      }
      setStatus("Se actualizó la composición. El original se conserva.");
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos actualizar el documento."));
    } finally {
      setBusy(false);
    }
  }

  async function unlinkDocument(doc: claims.ExpedientDocument) {
    if (
      busy ||
      !window.confirm(
        `Desvincular ${doc.filename} de este trámite? El original seguirá en Mis documentos.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const result = await authorized((token) =>
        claims.unlinkClaimExpedientDocument(claimId, doc.id, token),
      );
      resource.setData(result);
      setPageStates((current) => {
        const next = { ...current };
        delete next[doc.id];
        return next;
      });
      setDocumentOrder((current) => current.filter((id) => id !== doc.id));
      setStatus(
        "El documento se desvinculó del trámite. El original permanece guardado.",
      );
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos desvincular el documento."));
    } finally {
      setBusy(false);
    }
  }

  async function moveDocument(documentId: string, delta: number) {
    if (!expedient || busy) return;
    const ids = [...documentOrder];
    const index = ids.indexOf(documentId);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= ids.length) return;
    const current = ids[index];
    const target = ids[next];
    if (!current || !target) return;
    [ids[index], ids[next]] = [target, current];
    setDocumentOrder(ids);
    setBusy(true);
    setError(null);
    try {
      const result = await authorized(
        (token) => claims.reorderClaimExpedientDocuments(claimId, ids, token),
        { safeToRepeat: false },
      );
      resource.setData(result);
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos guardar el orden."));
      setDocumentOrder(expedient.documents.map((doc) => doc.id));
      await resource.reload();
    } finally {
      setBusy(false);
    }
  }

  function changePage(
    documentId: string,
    pageIndex: number,
    changes: Partial<claims.ExpedientPage>,
  ) {
    setPageStates((current) => ({
      ...current,
      [documentId]: (current[documentId] ?? []).map((page, index) =>
        index === pageIndex ? { ...page, ...changes } : page,
      ),
    }));
  }

  function movePage(documentId: string, pageIndex: number, delta: number) {
    setPageStates((current) => {
      const pages = [...(current[documentId] ?? [])];
      const next = pageIndex + delta;
      if (next < 0 || next >= pages.length) return current;
      const currentPage = pages[pageIndex];
      const nextPage = pages[next];
      if (!currentPage || !nextPage) return current;
      [pages[pageIndex], pages[next]] = [nextPage, currentPage];
      return {
        ...current,
        [documentId]: pages.map((page, position) => ({ ...page, position })),
      };
    });
  }

  function makeManifest(): claims.ExpedientManifest {
    const docs = new Map(
      (expedient?.documents ?? []).map((doc) => [doc.id, doc]),
    );
    return {
      schemaVersion: 1,
      documents: documentOrder.flatMap((documentId, position) => {
        const doc = docs.get(documentId);
        if (!doc) return [];
        return [
          {
            documentId,
            position,
            pages: (pageStates[documentId] ?? []).map((page) => ({ ...page })),
          },
        ];
      }),
    };
  }

  async function previewResult() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) =>
        claims.previewClaimExpedient(claimId, makeManifest(), token),
      );
      setPreview({
        blob,
        filename: "vista-previa-expediente.pdf",
        mimeType: "application/pdf",
      });
      setPreviewOpen(true);
    } catch (cause) {
      setError(
        describeComposeError(cause, "No pudimos preparar la vista previa."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    if (busy) return;
    // El servidor ignora el manifiesto si la clave ya existe: solo se reutiliza si no cambió.
    const manifest = makeManifest();
    const signature = JSON.stringify(manifest);
    const key =
      generation?.signature === signature
        ? generation.key
        : crypto.randomUUID();
    setGeneration({ key, signature });
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) => claims.generateClaimExpedient(claimId, key, manifest, token),
        { safeToRepeat: true },
      );
      setGeneration(null);
      await resource.reload();
      setStatus(
        "Se generó una nueva versión. Las versiones anteriores se conservaron.",
      );
    } catch (cause) {
      setError(
        describeComposeError(cause, "No pudimos generar el expediente PDF."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function previewDocument(doc: claims.ExpedientDocument) {
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) => downloadDocument(doc.id, token));
      setPreview({ blob, filename: doc.filename, mimeType: doc.mimeType });
      setPreviewOpen(true);
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos abrir el documento."));
    } finally {
      setBusy(false);
    }
  }

  async function previewSavedDocument() {
    const doc = savedDocuments.find((item) => item.id === savedDocumentId);
    if (!doc || busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) => downloadDocument(doc.id, token));
      setPreview({ blob, filename: doc.filename, mimeType: doc.mimeType });
      setPreviewOpen(true);
    } catch (cause) {
      setError(
        describeApiError(cause, "No pudimos abrir el documento guardado."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function replaceDocument(file?: File) {
    const old = replacementFor;
    if (!file || !old || busy) return;
    if (
      file.size > MAX_PDF_BYTES ||
      (!ACCEPTED.has(file.type) && !/\.(pdf|jpe?g|png)$/i.test(file.name))
    ) {
      setError("Seleccione un PDF, JPG, JPEG o PNG de hasta 15 MB.");
      return;
    }
    if (!old.documentType) {
      setError("Clasifique el documento antes de sustituirlo.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await authorized(
        (token) =>
          claims.uploadClaimExpedientFiles(
            claimId,
            [file],
            [old.documentType!.id],
            token,
          ),
        { safeToRepeat: false },
      );
      await authorized(
        (token) =>
          claims.updateClaimExpedientDocument(
            claimId,
            old.id,
            { includedInExpedient: false },
            token,
          ),
        { safeToRepeat: false },
      );
      resource.setData(result);
      setPageStates((current) => ({
        ...current,
        [old.id]: (current[old.id] ?? []).map((page) => ({
          ...page,
          included: false,
        })),
      }));
      await resource.reload();
      setStatus(
        "Se incorporó el reemplazo. El documento anterior permanece almacenado.",
      );
    } catch (cause) {
      setError(describeApiError(cause, "No pudimos sustituir el documento."));
    } finally {
      setReplacementFor(null);
      setBusy(false);
    }
  }

  const includedCount = useMemo(
    () =>
      Object.values(pageStates)
        .flat()
        .filter((page) => page.included).length,
    [pageStates],
  );
  const previewLoader = useCallback(
    async () => preview?.blob ?? new Blob(),
    [preview],
  );

  return (
    <section
      className="claim-expedient"
      aria-labelledby={`expedient-${claimId}`}
    >
      <h3 id={`expedient-${claimId}`}>Expediente documental</h3>
      <p className="phase-muted">
        La póliza sirve como referencia y no se agrega automáticamente. La
        aseguradora indicada en los documentos no está verificada
        automáticamente.
      </p>
      {expedient?.insurer.name && (
        <p className="claim-expedient__insurer">
          Aseguradora de la póliza: {expedient.insurer.name} · documentos: no
          verificados
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {status && <Alert tone="success">{status}</Alert>}
      {(resource.error || !expedient) && (
        <p role="status">
          {resource.error ?? "Cargando documentos del trámite…"}
        </p>
      )}
      {typeResource.error && (
        <LoadState
          error={typeResource.error}
          label="Cargando categorías"
          onRetry={() => void typeResource.reload()}
        />
      )}
      <div
        className={`claim-expedient__drop${dragging ? " claim-expedient__drop--active" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <input
          ref={input}
          className="claim-expedient__input"
          type="file"
          accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
          multiple
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = "";
          }}
          aria-label="Agregar archivos al expediente"
        />
        <p>
          Agregue PDF, JPG, JPEG o PNG (hasta 2 por grupo y 30 MB por carga).
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => input.current?.click()}
          disabled={busy}
        >
          Seleccionar archivos
        </Button>
      </div>
      {pending.length > 0 && (
        <div className="claim-expedient__pending">
          <h4>Archivos por agregar</h4>
          {pending.map((item, index) => (
            <div
              className="claim-expedient__pending-row"
              key={`${item.file.name}-${item.file.lastModified}-${index}`}
            >
              <span>
                {item.file.name} · {formatType(fileMime(item.file))} ·{" "}
                {formatFileSize(item.file.size)}
              </span>
              <label>
                Categoría
                <select
                  value={typeIdOf(item)}
                  onChange={(event) =>
                    setPending((current) =>
                      current.map((entry, i) =>
                        i === index
                          ? { ...entry, typeId: event.target.value }
                          : entry,
                      ),
                    )
                  }
                >
                  {types.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPreview({
                    blob: item.file,
                    filename: item.file.name,
                    mimeType: fileMime(item.file),
                  });
                  setPreviewOpen(true);
                }}
              >
                Previsualizar
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setPending((current) => current.filter((_, i) => i !== index))
                }
              >
                Quitar
              </Button>
            </div>
          ))}
          <Button
            type="button"
            loading={busy}
            onClick={() => void uploadPending()}
            disabled={busy || pending.some((item) => !typeIdOf(item))}
          >
            Guardar originales
          </Button>
        </div>
      )}
      <div className="claim-expedient__saved-documents">
        {!savedDocumentsLoaded ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => void loadSavedDocuments()}
            disabled={busy}
          >
            Buscar documentos guardados
          </Button>
        ) : (
          <>
            <label>
              Documento guardado
              <select
                aria-label="Documento guardado"
                value={savedDocumentId}
                onChange={(event) => setSavedDocumentId(event.target.value)}
                disabled={busy}
              >
                <option value="">Seleccione un documento</option>
                {savedDocuments
                  .filter(
                    (doc) =>
                      !expedient?.documents.some(
                        (attached) => attached.id === doc.id,
                      ),
                  )
                  .map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.filename} · Privado · {formatType(doc.mimeType)} ·{" "}
                      {new Date(doc.createdAt).toLocaleDateString("es-CR")}
                    </option>
                  ))}
              </select>
            </label>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void previewSavedDocument()}
              disabled={busy || !savedDocumentId}
            >
              Previsualizar documento guardado
            </Button>
            <label>
              Categoría
              <select
                aria-label="Categoría del documento guardado"
                value={savedDocumentTypeId}
                onChange={(event) => setSavedDocumentTypeId(event.target.value)}
                disabled={busy}
              >
                <option value="">Seleccione una categoría</option>
                {types.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void attachSavedDocument()}
              disabled={busy || !savedDocumentId || !savedDocumentTypeId}
            >
              Vincular al trámite
            </Button>
          </>
        )}
      </div>
      <div className="claim-expedient__list">
        <h4>Documentos originales</h4>
        {expedient?.documents.length ? (
          documentOrder.map((id, index) => {
            const doc = expedient.documents.find((item) => item.id === id);
            if (!doc) return null;
            const pages = pageStates[doc.id] ?? [];
            // Con todas sus páginas fuera, el documento no está en el PDF aunque el servidor lo marque.
            const inPdf =
              doc.included &&
              (!pages.length || pages.some((page) => page.included));
            return (
              <article
                className={`claim-expedient__document${inPdf ? "" : " is-excluded"}`}
                key={doc.id}
              >
                <div className="claim-expedient__document-head">
                  <div>
                    <strong>{doc.filename}</strong>
                    <span>
                      {formatType(doc.mimeType)} ·{" "}
                      {formatFileSize(doc.sizeBytes)} · {pages.length}{" "}
                      {pages.length === 1 ? "página" : "páginas"}
                    </span>
                    <label>
                      Categoría
                      <select
                        value={doc.documentType?.id ?? ""}
                        onChange={(event) =>
                          void updateDocument(doc.id, {
                            documentTypeItemId: event.target.value || null,
                          })
                        }
                        disabled={busy}
                      >
                        <option value="">Seleccione una categoría</option>
                        {types.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="claim-expedient__actions">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void moveDocument(doc.id, -1)}
                      disabled={busy || index === 0}
                      aria-label="Mover documento arriba"
                    >
                      ↑
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void moveDocument(doc.id, 1)}
                      disabled={busy || index === documentOrder.length - 1}
                      aria-label="Mover documento abajo"
                    >
                      ↓
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void previewDocument(doc)}
                      disabled={busy}
                    >
                      Previsualizar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReplacementFor(doc);
                        replacementInput.current?.click();
                      }}
                      disabled={busy}
                    >
                      Sustituir
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void unlinkDocument(doc)}
                      disabled={busy}
                    >
                      Desvincular (conservar original)
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void updateDocument(doc.id, {
                          includedInExpedient: !inPdf,
                        })
                      }
                      disabled={busy}
                    >
                      {inPdf ? "Retirar del PDF" : "Incluir en PDF"}
                    </Button>
                  </div>
                </div>
                <div className="claim-expedient__pages">
                  {pages.map((page, pageIndex) => (
                    <div
                      className={`claim-expedient__page${page.included ? "" : " is-excluded"}`}
                      key={`${doc.id}-${page.sourcePage}`}
                    >
                      <span>
                        Página {page.sourcePage} · giro {page.rotation}°
                      </span>
                      <div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => movePage(doc.id, pageIndex, -1)}
                          disabled={busy || pageIndex === 0}
                          aria-label={`Mover página ${page.sourcePage} arriba`}
                        >
                          ↑
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => movePage(doc.id, pageIndex, 1)}
                          disabled={busy || pageIndex === pages.length - 1}
                          aria-label={`Mover página ${page.sourcePage} abajo`}
                        >
                          ↓
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            changePage(doc.id, pageIndex, {
                              rotation: ((page.rotation + 90) %
                                360) as claims.ExpedientPage["rotation"],
                            })
                          }
                          disabled={busy}
                        >
                          Rotar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (
                              page.included &&
                              !window.confirm(
                                `¿Excluir la página ${page.sourcePage}? El original se conservará.`,
                              )
                            )
                              return;
                            changePage(doc.id, pageIndex, {
                              included: !page.included,
                            });
                          }}
                          disabled={busy}
                        >
                          {page.included ? "Excluir página" : "Incluir página"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })
        ) : (
          <p className="phase-muted">Aún no hay documentos en este trámite.</p>
        )}
      </div>
      <input
        ref={replacementInput}
        className="claim-expedient__input"
        type="file"
        accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
        onChange={(event) => {
          void replaceDocument(event.target.files?.[0]);
          event.target.value = "";
        }}
        aria-label="Seleccionar documento sustituto"
      />
      <p className="phase-muted">
        Se incluirán {includedCount} páginas. Las páginas excluidas y rotaciones
        quedarán registradas en la versión generada.
      </p>
      <div className="claim-expedient__footer">
        <Button
          type="button"
          variant="secondary"
          loading={busy && !previewOpen}
          onClick={() => void previewResult()}
          disabled={busy || includedCount === 0}
        >
          Previsualizar expediente
        </Button>
        <Button
          type="button"
          loading={busy}
          onClick={() => void generate()}
          disabled={busy || includedCount === 0 || !expedient?.documents.length}
        >
          Generar PDF consolidado
        </Button>
      </div>
      {expedient?.versions.length ? (
        <div className="claim-expedient__versions">
          <h4>Versiones generadas</h4>
          <ul>
            {expedient.versions.map((version) => (
              <li key={version.id}>
                <span>
                  Versión {version.versionNumber} · {version.pageCount} páginas
                  · SHA-256 {version.sha256.slice(0, 12)}…
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void (async () => {
                      setBusy(true);
                      try {
                        const blob = await authorized((token) =>
                          claims.downloadClaimExpedient(
                            version.documentId,
                            token,
                          ),
                        );
                        const url = URL.createObjectURL(blob);
                        const anchor = document.createElement("a");
                        anchor.href = url;
                        anchor.download = version.filename;
                        anchor.click();
                        URL.revokeObjectURL(url);
                      } catch (cause) {
                        setError(
                          describeApiError(
                            cause,
                            "No pudimos descargar el expediente.",
                          ),
                        );
                      } finally {
                        setBusy(false);
                      }
                    })()
                  }
                  disabled={busy}
                >
                  Descargar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {previewOpen && preview?.mimeType === "application/pdf" && (
        <PdfViewer
          loadBlob={previewLoader}
          title="Vista previa del expediente"
          filename={preview.filename}
          onClose={() => setPreviewOpen(false)}
        />
      )}
      {previewOpen &&
        preview &&
        preview.mimeType !== "application/pdf" &&
        previewUrl && (
          <div
            className="claim-expedient__image-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setPreviewOpen(false);
            }}
          >
            <div
              className="claim-expedient__image-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={`Vista previa de ${preview.filename}`}
            >
              <div>
                <strong>{preview.filename}</strong>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setPreviewOpen(false)}
                >
                  Cerrar
                </Button>
              </div>
              <img
                src={previewUrl}
                alt={`Vista previa de ${preview.filename}`}
              />
            </div>
          </div>
        )}
    </section>
  );
}
