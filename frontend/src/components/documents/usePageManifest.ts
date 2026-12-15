import { useCallback, useState } from "react";
import type { ExpedientPage } from "../../types/documentLibrary";
import {
  buildManifest,
  initialPages,
  reorderPages,
  rotatePage,
  togglePage,
} from "./pageManifest";

/**
 * Páginas editadas por documento. Se conservan mientras la pantalla está abierta, aunque se
 * deseleccione el documento. Nunca modifican el original: solo alimentan el manifiesto.
 */
export function usePageManifest() {
  const [pages, setPages] = useState<Record<string, ExpedientPage[]>>({});

  const ensure = useCallback((documentId: string, count: number) => {
    setPages((current) =>
      current[documentId] || count < 1
        ? current
        : { ...current, [documentId]: initialPages(count) },
    );
  }, []);
  const change = useCallback(
    (documentId: string, update: (pages: ExpedientPage[]) => ExpedientPage[]) =>
      setPages((current) => {
        const list = current[documentId];
        return list ? { ...current, [documentId]: update(list) } : current;
      }),
    [],
  );
  const reorder = useCallback(
    (documentId: string, from: number, to: number) =>
      change(documentId, (list) => reorderPages(list, from, to)),
    [change],
  );
  const rotate = useCallback(
    (documentId: string, sourcePage: number, direction: "left" | "right") =>
      change(documentId, (list) => rotatePage(list, sourcePage, direction)),
    [change],
  );
  const toggle = useCallback(
    (documentId: string, sourcePage: number) =>
      change(documentId, (list) => togglePage(list, sourcePage)),
    [change],
  );
  const forget = useCallback(
    (documentId: string) =>
      setPages((current) => {
        const next = { ...current };
        delete next[documentId];
        return next;
      }),
    [],
  );
  const manifestFor = useCallback(
    (order: string[]) => buildManifest(order, pages),
    [pages],
  );
  return { pages, ensure, reorder, rotate, toggle, forget, manifestFor };
}
