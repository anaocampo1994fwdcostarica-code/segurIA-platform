// Catálogos públicos de la portada (sin sesión): carga, error y reintento.
import { useCallback, useEffect, useState } from "react";
import {
  getPublicCatalog,
  type PublicCatalogItem,
} from "../services/catalogService";

export function usePublicCatalog(catalog: "public_faq" | "public_contact") {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    items: PublicCatalogItem[] | null;
    failed: boolean;
  }>({ items: null, failed: false });

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getPublicCatalog(catalog, controller.signal))
      .then(({ items }) => {
        if (!controller.signal.aborted) setState({ items, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ items: null, failed: true });
      });
    return () => controller.abort();
  }, [catalog, attempt]);

  const retry = useCallback(() => {
    setState({ items: null, failed: false });
    setAttempt((value) => value + 1);
  }, []);

  return { ...state, retry };
}
