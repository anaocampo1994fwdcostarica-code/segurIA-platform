// Fuentes de una respuesta en formato compacto: «Fuente: Condiciones generales, p. 4».
import type { Citation } from "../../services/intelligenceService";
import { sourceLabel, uniqueCitations } from "./citationSources";

export default function SourceChips({ citations }: { citations: Citation[] }) {
  const sources = uniqueCitations(citations);
  if (sources.length === 0) return null;
  return (
    <ul className="assistant-chips" aria-label="Fuentes">
      {sources.map((citation) => (
        <li key={`${citation.type}-${citation.id}-${citation.pageNumber}`}>
          {sourceLabel(citation)}
        </li>
      ))}
    </ul>
  );
}
