import {
  DOC_CATEGORY_LABELS,
  type LibraryDocument,
} from "../../types/documentLibrary";
import { claimRefLabel, isConsolidatedDoc } from "./libraryFormat";

export type GroupBy = "claim" | "category";

export interface Group {
  key: string;
  label: string;
  claimId: string | null;
  documents: LibraryDocument[];
}

const NO_CLAIM = "Sin trámite";
const NO_CATEGORY = "Sin categoría";
const CONSOLIDATED = "consolidado";
/** Los consolidados van primero y lo que no tiene grupo, al final. */
const rank = (key: string) =>
  key === CONSOLIDATED ? -1 : key === "none" ? 1 : 0;

export function groupDocuments(
  documents: LibraryDocument[],
  groupBy: GroupBy,
): Group[] {
  const groups = new Map<string, Group>();
  for (const doc of documents) {
    let key: string;
    let label: string;
    let claimId: string | null = null;
    if (isConsolidatedDoc(doc)) {
      // Grupo propio en ambas agrupaciones: se encuentra aunque no tenga reembolso.
      key = CONSOLIDATED;
      label = DOC_CATEGORY_LABELS.consolidado;
    } else if (groupBy === "claim") {
      const claim = doc.claims[0];
      key = claim ? `claim:${claim.id}` : "none";
      label = claim ? claimRefLabel(claim) : NO_CLAIM;
      claimId = claim?.id ?? null;
    } else {
      key = doc.docCategory ?? "none";
      label = doc.docCategory
        ? DOC_CATEGORY_LABELS[doc.docCategory]
        : NO_CATEGORY;
    }
    const group = groups.get(key) ?? { key, label, claimId, documents: [] };
    group.documents.push(doc);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => rank(a.key) - rank(b.key) || a.label.localeCompare(b.label, "es"),
  );
}
