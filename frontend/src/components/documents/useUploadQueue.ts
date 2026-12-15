import { useCallback, useRef, useState } from "react";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import * as library from "../../services/documentLibraryService";
import type { LibraryDocument } from "../../types/documentLibrary";
import type { Authorized } from "./useDocumentLibrary";
import {
  describeLibraryError,
  nameFromFile,
  validateLibraryFile,
} from "./libraryFormat";

export type UploadStatus = "ready" | "uploading" | "done" | "error";
export interface UploadItem {
  id: string;
  file: File;
  displayName: string;
  status: UploadStatus;
  message: string | null;
}

/**
 * Cola de carga: una petición por archivo, en secuencia. Un archivo con error no detiene los
 * demás. El nombre editable solo se envía al confirmar («Subir»); si se deja vacío no se envía.
 */
export function useUploadQueue(
  authorized: Authorized,
  onUploaded: (doc: LibraryDocument) => void,
) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [running, setRunning] = useState(false);
  const counter = useRef(0);
  const guard = useRef(false);

  const patch = useCallback((id: string, changes: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }, []);

  const add = useCallback((files: File[]) => {
    setItems((current) => [
      ...current,
      ...files.map((file) => {
        counter.current += 1;
        const problem = validateLibraryFile(file);
        return {
          id: `upload-${counter.current}`,
          file,
          displayName: nameFromFile(file),
          status: problem ? ("error" as const) : ("ready" as const),
          message: problem,
        };
      }),
    ]);
  }, []);

  const rename = useCallback(
    (id: string, displayName: string) => patch(id, { displayName }),
    [patch],
  );
  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);
  const clearFinished = useCallback(() => {
    setItems((current) => current.filter((item) => item.status !== "done"));
  }, []);

  const start = useCallback(
    async (snapshot: UploadItem[]) => {
      if (guard.current) return;
      const queue = snapshot.filter((item) => item.status === "ready");
      if (!queue.length) return;
      guard.current = true;
      setRunning(true);
      for (const item of queue) {
        patch(item.id, { status: "uploading", message: null });
        try {
          const name = item.displayName.trim();
          const result = await authorized(
            (token) =>
              library.uploadLibraryDocument(
                item.file,
                { displayName: name || undefined },
                token,
              ),
            { safeToRepeat: false },
          );
          onUploaded(result.document);
          patch(item.id, {
            status: "done",
            message: result.duplicateOf
              ? "Ya tenía un archivo idéntico; se cargó otra copia."
              : "Cargado.",
          });
        } catch (error) {
          if (error instanceof StaleSessionError) {
            patch(item.id, { status: "ready" });
            break;
          }
          patch(item.id, {
            status: "error",
            message: describeLibraryError(
              error,
              "No pudimos cargar este archivo. Inténtelo de nuevo.",
            ),
          });
        }
      }
      guard.current = false;
      setRunning(false);
    },
    [authorized, onUploaded, patch],
  );

  return { items, running, add, rename, remove, clearFinished, start };
}
