import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthContextValue } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import * as library from "../../services/documentLibraryService";
import type {
  LibraryDocument,
  LibraryFilters,
} from "../../types/documentLibrary";
import { describeLibraryError, isOutdatedServer } from "./libraryFormat";

export type Authorized = AuthContextValue["authorized"];

interface ListState {
  documents: LibraryDocument[] | null;
  total: number;
  error: string | null;
  /** El servidor respondió 404: todavía no tiene la biblioteca (servidor desactualizado). */
  outdated: boolean;
}

/**
 * Lista de la biblioteca con filtros en el servidor. Conserva la lista anterior mientras llega
 * la nueva y descarta respuestas viejas. `known` recuerda cada documento visto, aunque un
 * filtro lo oculte después, para que la selección y el editor no lo pierdan.
 */
export function useDocumentLibrary(
  authorized: Authorized,
  filters: LibraryFilters,
) {
  const [state, setState] = useState<ListState>({
    documents: null,
    total: 0,
    error: null,
    outdated: false,
  });
  const [known, setKnown] = useState<Record<string, LibraryDocument>>({});
  const sequence = useRef(0);
  const { q, category, claimId } = filters;

  const reload = useCallback(async () => {
    const current = (sequence.current += 1);
    setState((previous) => ({ ...previous, error: null, outdated: false }));
    try {
      const data = await authorized((token) =>
        library.listLibraryDocuments(token, {
          q,
          category,
          claimId,
          limit: 200,
          offset: 0,
        }),
      );
      if (current !== sequence.current) return;
      setState({
        documents: data.documents,
        total: data.total,
        error: null,
        outdated: false,
      });
      setKnown((previous) => ({
        ...previous,
        ...Object.fromEntries(data.documents.map((doc) => [doc.id, doc])),
      }));
    } catch (error) {
      if (current !== sequence.current || error instanceof StaleSessionError)
        return;
      const outdated = isOutdatedServer(error);
      setState((previous) => ({
        ...previous,
        outdated,
        error: outdated
          ? "El servidor aún no tiene esta función; reinícielo."
          : describeLibraryError(error, "No pudimos cargar sus documentos."),
      }));
    }
  }, [authorized, q, category, claimId]);

  useEffect(() => {
    const timer = setTimeout(() => void reload(), q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [reload, q]);

  /** Refleja un documento devuelto por el servidor (renombrar, categoría, vínculo, nuevo). */
  const upsert = useCallback((doc: LibraryDocument) => {
    setKnown((previous) => ({ ...previous, [doc.id]: doc }));
    setState((previous) => {
      if (!previous.documents) return previous;
      const exists = previous.documents.some((item) => item.id === doc.id);
      return {
        ...previous,
        total: exists ? previous.total : previous.total + 1,
        documents: exists
          ? previous.documents.map((item) => (item.id === doc.id ? doc : item))
          : [doc, ...previous.documents],
      };
    });
  }, []);

  const remove = useCallback((id: string) => {
    setKnown((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
    setState((previous) => ({
      ...previous,
      total: Math.max(0, previous.total - 1),
      documents: previous.documents?.filter((doc) => doc.id !== id) ?? null,
    }));
  }, []);

  return { ...state, known, reload, upsert, remove };
}
