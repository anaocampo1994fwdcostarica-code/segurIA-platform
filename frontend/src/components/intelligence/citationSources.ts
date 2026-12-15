import type { Citation } from "../../services/intelligenceService";

/** Una misma fuente y página citada en varios puntos se muestra una sola vez. */
export function uniqueCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = `${citation.type}:${citation.id}:${citation.pageNumber ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sourceLabel(citation: Citation): string {
  const page =
    citation.pageNumber !== null ? `, p. ${citation.pageNumber}` : "";
  return citation.type === "knowledge"
    ? `Conocimiento general: ${citation.title}`
    : `Fuente: ${citation.title}${page}`;
}
