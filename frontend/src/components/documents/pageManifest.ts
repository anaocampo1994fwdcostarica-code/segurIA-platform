// Edición de páginas sin tocar el original: todo vive en un manifiesto que se envía al unificar.
import type {
  ExpedientManifest,
  ExpedientPage,
} from "../../types/documentLibrary";

export type Rotation = ExpedientPage["rotation"];

export function initialPages(count: number): ExpedientPage[] {
  return Array.from({ length: count }, (_, index) => ({
    sourcePage: index + 1,
    position: index,
    included: true,
    rotation: 0 as Rotation,
  }));
}

const renumber = (pages: ExpedientPage[]) =>
  pages.map((page, position) => ({ ...page, position }));

/** Mueve la página de `from` a `to` (arrastrar) y renumera las posiciones 0..n-1. */
export function reorderPages(
  pages: ExpedientPage[],
  from: number,
  to: number,
): ExpedientPage[] {
  if (from === to || from < 0 || to < 0) return pages;
  if (from >= pages.length || to >= pages.length) return pages;
  const next = [...pages];
  const [moved] = next.splice(from, 1);
  if (!moved) return pages;
  next.splice(to, 0, moved);
  return renumber(next);
}

export function rotatePage(
  pages: ExpedientPage[],
  sourcePage: number,
  direction: "left" | "right",
): ExpedientPage[] {
  return pages.map((page) =>
    page.sourcePage === sourcePage
      ? {
          ...page,
          rotation: ((page.rotation + (direction === "right" ? 90 : 270)) %
            360) as Rotation,
        }
      : page,
  );
}

export function togglePage(
  pages: ExpedientPage[],
  sourcePage: number,
): ExpedientPage[] {
  return pages.map((page) =>
    page.sourcePage === sourcePage
      ? { ...page, included: !page.included }
      : page,
  );
}

export const includedCount = (pages: ExpedientPage[] | undefined) =>
  pages?.filter((page) => page.included).length ?? 0;

/** Manifiesto completo (todas las páginas, con included true/false). Null si falta alguno. */
export function buildManifest(
  order: string[],
  pagesByDocument: Record<string, ExpedientPage[] | undefined>,
): ExpedientManifest | null {
  if (!order.length) return null;
  const documents: ExpedientManifest["documents"] = [];
  for (const [position, documentId] of order.entries()) {
    const pages = pagesByDocument[documentId];
    if (!pages?.length) return null;
    documents.push({
      documentId,
      position,
      pages: pages.map((page, index) => ({ ...page, position: index })),
    });
  }
  return { schemaVersion: 1, documents };
}
