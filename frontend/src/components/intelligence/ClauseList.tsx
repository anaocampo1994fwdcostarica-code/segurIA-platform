import { Badge } from "../design-system";
import type {
  Clause,
  ClauseType,
  Target,
} from "../../services/intelligenceService";
import PageVerifier from "./PageVerifier";
import { CLAUSE_TYPES } from "./labels";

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
    return (
      <div key={type} className="ai-stack">
        <h3>{CLAUSE_TYPES[type]}</h3>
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
                  ? ` · Monto: ${clause.currency ?? ""} ${clause.amount.toLocaleString("es-CR")}`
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
      </div>
    );
  });
}
