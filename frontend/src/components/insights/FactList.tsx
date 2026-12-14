// Datos leídos directamente de la póliza (sin análisis con IA), con su página y su estado.
import type { PolicyFact } from "../../types/insights";
import Source from "../preanalysis/Source";
import { keepAmounts } from "../../utils/format";

export default function FactList({
  title,
  facts,
}: {
  title: string;
  facts: PolicyFact[];
}) {
  if (facts.length === 0) return null;
  return (
    <div className="ai-section ai-section--found">
      <h4>{title}</h4>
      <ul aria-label={title}>
        {facts.map((fact, index) => (
          <li key={index}>
            {keepAmounts(fact.statement)}
            <Source items={[fact]} />
          </li>
        ))}
      </ul>
    </div>
  );
}
