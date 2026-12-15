import type { Citation, Target } from "../../services/intelligenceService";
import PageVerifier from "./PageVerifier";
import { formatDateTime } from "../../utils/format";

export default function Citations({
  citations,
  target,
}: {
  citations: Citation[];
  /** Sin versión conocida no se ofrece abrir la página citada. */
  target?: Target;
}) {
  if (citations.length === 0) return null;
  return (
    <ul className="ai-citations" aria-label="Citas">
      {citations.map((citation, index) => (
        <li key={`${citation.ref}-${index}`}>
          <blockquote>{citation.quote}</blockquote>
          <p className="ds-note">
            {citation.type === "knowledge"
              ? "Conocimiento general"
              : "Su póliza"}
            {": "}
            {citation.title}
            {citation.pageNumber !== null
              ? ` · Página ${citation.pageNumber}`
              : ""}
            {citation.sectionRef ? ` · ${citation.sectionRef}` : ""}
            {citation.verifiedAt
              ? ` · Verificado: ${formatDateTime(citation.verifiedAt)}`
              : ""}
          </p>
          {target &&
            citation.type === "clause" &&
            citation.pageNumber !== null && (
              <PageVerifier
                target={target}
                pageNumber={citation.pageNumber}
                quote={citation.quote}
              />
            )}
          {/* Solo enlaces https: cualquier otro esquema se omite. */}
          {citation.sourceUrl?.startsWith("https://") && (
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir fuente (pestaña nueva)
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
