// Fuente de una afirmación: página y cita literal del documento, en un detalle discreto.
import type { Cited } from "../../services/preanalysisService";
import { keepAmounts } from "../../utils/format";

export default function Source({ items }: { items: Array<Partial<Cited>> }) {
  const cited = items.filter((item): item is Cited =>
    Boolean(item.page && item.quote),
  );
  if (cited.length === 0) return null;
  const pages = [...new Set(cited.map((item) => item.page))].join(", ");
  return (
    <details className="pre-source">
      <summary>Fuente: póliza · Página {pages}</summary>
      {cited.map((item) => (
        <blockquote key={`${item.page}-${item.quote}`}>
          {keepAmounts(item.quote)} <small>(página {item.page})</small>
        </blockquote>
      ))}
    </details>
  );
}
