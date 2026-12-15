// Fuente de una afirmación: página y cita literal del documento, en un detalle discreto.
import type { Cited } from "../../services/preanalysisService";
import type { Confirmation } from "../../types/insights";
import ConfirmationBadge from "../insights/ConfirmationBadge";
import { keepAmounts } from "../../utils/format";

export default function Source({
  items,
}: {
  items: Array<Partial<Cited> & { confirmation?: Confirmation }>;
}) {
  const cited = items.filter((item): item is Cited =>
    Boolean(item.page && item.quote),
  );
  if (cited.length === 0) return null;
  const pages = [...new Set(cited.map((item) => item.page))].join(", ");
  // Con un solo dato pendiente, el conjunto no se presenta como confirmado.
  const states = items.map((item) => item.confirmation).filter(Boolean);
  const state = states.includes("pending") ? "pending" : states[0];
  return (
    <>
      {state && (
        <p>
          <ConfirmationBadge value={state} />
        </p>
      )}
      <details className="pre-source">
        <summary>Fuente: póliza · Página {pages}</summary>
        {cited.map((item) => (
          <blockquote key={`${item.page}-${item.quote}`}>
            {keepAmounts(item.quote)} <small>(página {item.page})</small>
          </blockquote>
        ))}
      </details>
    </>
  );
}
