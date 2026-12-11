import { Badge } from "../design-system";
import type {
  Clause,
  ClauseType,
  Target,
} from "../../services/intelligenceService";
import PageVerifier from "./PageVerifier";
import { CLAUSE_TYPES } from "./labels";
import { formatMoney } from "../../utils/format";

export default function ClauseList({
  clauses,
  target,
}: {
  clauses: Clause[];
  target: Target;
}) {
  return (Object.keys(CLAUSE_TYPES) as ClauseType[]).map((type) => {
    const group = clauses.filter((clause) => clause.clauseType === type);
    if (group.length === 0) return null;
    // Con muchas cláusulas las categorías empiezan plegadas: el recuento sigue a la vista.
    return (
      <details
        key={type}
        className="ai-stack analysis-section"
        open={clauses.length <= 12}
      >
        <summary>
          {CLAUSE_TYPES[type]} <span>({group.length})</span>
        </summary>
        <ul className="ai-list">
          {group.map((clause) => (
            <li key={clause.id}>
              <h4>{clause.title}</h4>
              <Badge tone={clause.confirmed ? "success" : "warning"}>
                {clause.confirmed ? "Confirmada" : "Sin confirmar"}
              </Badge>
              <blockquote>{clause.quote}</blockquote>
              <p className="ds-note">
                Página {clause.pageNumber}
                {clause.sectionRef ? ` · ${clause.sectionRef}` : ""}
                {clause.amount !== null
                  ? ` · Monto: ${formatMoney(clause.amount, clause.currency)}`
                  : ""}
              </p>
              <PageVerifier
                target={target}
                pageNumber={clause.pageNumber}
                quote={clause.quote}
              />
            </li>
          ))}
        </ul>
      </details>
    );
  });
}
