// Lista de cláusulas de un apartado; las listas largas se pueden plegar.
import type { Target } from "../../services/intelligenceService";
import ClauseCard, { type NumberedClause } from "./ClauseCard";
import { isVerified } from "./clauseGroups";

/** A partir de más elementos, la lista se puede plegar. */
const COLLAPSE_OVER = 8;

export default function ClauseGroup({
  items,
  target,
  level,
  empty,
  noun,
  open = false,
}: {
  items: NumberedClause[];
  target: Target;
  level: 3 | 4;
  empty: string;
  /** Nombre en plural: sin él la lista nunca se pliega. */
  noun?: string;
  open?: boolean;
}) {
  if (items.length === 0) return <p className="key-data__empty">{empty}</p>;
  const list = (
    <ul className="clause-list">
      {items.map((clause) => (
        <ClauseCard
          key={clause.id}
          clause={clause}
          target={target}
          level={level}
        />
      ))}
    </ul>
  );
  if (!noun || items.length <= COLLAPSE_OVER) return list;
  const unverified = items.filter((clause) => !isVerified(clause)).length;
  return (
    // Una advertencia nunca queda escondida: con citas sin verificar la lista empieza abierta.
    <details className="key-data__more" open={open || unverified > 0}>
      <summary>
        {items.length} {noun}
        {unverified > 0 && ` · ${unverified} sin verificar`}
      </summary>
      {list}
    </details>
  );
}
