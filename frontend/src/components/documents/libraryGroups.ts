import {
  DOC_CATEGORY_LABELS,
  type LibraryDocument,
} from "../../types/documentLibrary";

export type GroupBy = "claim" | "category";

export interface Group {
  key: string;
  label: string;
  claimId: string | null;
  documents: LibraryDocument[];
}

const NO_CLAIM = "Sin trámite";
const NO_CATEGORY = "Sin categoría";

export function groupDocuments(
  documents: LibraryDocument[],
  groupBy: GroupBy,
): Group[] {
  const groups = new Map<string, Group>();
  for (const doc of documents) {
    let key: string;
    let label: string;
    let claimId: string | null = null;
    if (groupBy === "claim") {
      const claim = doc.claims[0];
      key = claim ? `claim:${claim.id}` : "none";
      label = claim
        ? claim.reference
          ? `${claim.reference} – ${claim.careLabel}`
          : claim.careLabel
        : NO_CLAIM;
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
  return [...groups.values()].sort((a, b) =>
    a.key === "none"
      ? 1
      : b.key === "none"
        ? -1
        : a.label.localeCompare(b.label, "es"),
  );
}
