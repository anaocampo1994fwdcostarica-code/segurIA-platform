import { useCallback, useState } from "react";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { ApiError } from "../../services/api";
import * as library from "../../services/documentLibraryService";
import type {
  ExpedientManifest,
  LibraryDocument,
} from "../../types/documentLibrary";
import { describeLibraryError, pdfFilename } from "./libraryFormat";
import type { Authorized } from "./useDocumentLibrary";

export const DEFAULT_PDF_NAME = "Documentacion_reembolso.pdf";

interface Result {
  doc: LibraryDocument;
  signature: string;
  sources: string[];
}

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

/**
 * Unificación de la selección actual. El último resultado sigue vigente mientras comparta algún
 * documento con la selección; si el manifiesto cambió, queda «desactualizado» y la siguiente
 * unificación crea una nueva versión (`replacesDocumentId`).
 */
export function useConsolidation({
  authorized,
  manifest,
  selected,
  onCreated,
}: {
  authorized: Authorized;
  manifest: ExpedientManifest | null;
  selected: string[];
  onCreated: (doc: LibraryDocument) => void;
}) {
  const [result, setResult] = useState<Result | null>(null);
  // El servidor ignora el manifiesto si la clave ya existe: solo se reutiliza si nada cambió.
  const [generation, setGeneration] = useState<{
    key: string;
    signature: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const signature = manifest ? JSON.stringify(manifest) : null;
  const current =
    result && result.sources.some((id) => selected.includes(id))
      ? result
      : null;
  const stale = current !== null && current.signature !== signature;

  /** Devuelve true si el PDF quedó generado. */
  async function unify(rawName: string): Promise<boolean> {
    if (busy || !manifest || !signature) return false;
    const name = pdfFilename(rawName.trim() || DEFAULT_PDF_NAME);
    const sources = [...selected];
    const replaces = current?.doc.id;
    const request = (replacesDocumentId: string | undefined) => {
      const attempt = JSON.stringify([signature, name, replacesDocumentId]);
      const key = generation?.signature === attempt ? generation.key : newKey();
      setGeneration({ key, signature: attempt });
      return authorized(
        (token) =>
          library.consolidateLibraryDocuments(
            {
              generationKey: key,
              name,
              manifest,
              ...(replacesDocumentId ? { replacesDocumentId } : {}),
            },
            token,
          ),
        { safeToRepeat: true },
      );
    };
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      let response;
      try {
        response = await request(replaces);
      } catch (cause) {
        const gone =
          replaces && cause instanceof ApiError && cause.status === 404;
        if (!gone) throw cause;
        response = await request(undefined);
        setWarning(
          "El PDF anterior ya no existe; se generó como un documento nuevo.",
        );
      }
      setGeneration(null);
      onCreated(response.document);
      setResult({ doc: response.document, signature, sources });
      return true;
    } catch (cause) {
      setError(
        cause instanceof StaleSessionError
          ? "Su sesión venció. Inténtelo de nuevo."
          : describeLibraryError(
              cause,
              "No pudimos unificar los documentos. Inténtelo de nuevo.",
            ),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  const forget = useCallback((documentId: string) => {
    setResult((value) => (value?.doc.id === documentId ? null : value));
  }, []);

  return {
    result: current,
    stale,
    busy,
    error,
    warning,
    ready: signature !== null,
    unify,
    forget,
  };
}

export type Consolidation = ReturnType<typeof useConsolidation>;
