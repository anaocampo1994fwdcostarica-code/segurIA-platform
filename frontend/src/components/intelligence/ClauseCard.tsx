// Una cláusula, una sola vez: texto, monto, sección, estado de la cita y verificación en página.
import type { Clause, Target } from "../../services/intelligenceService";
import { formatMoney, keepAmounts } from "../../utils/format";
import { tableRow } from "./benefitRows";
import CitationStatus from "./CitationStatus";
import {
  copayKind,
  hasOwnTitle,
  isGenericLabel,
  shownTitle,
} from "./clauseGroups";
import { CLAUSE_TYPES } from "./labels";
import PageVerifier from "./PageVerifier";

// Cifras como 8 000 000, 8.000.000 o 1,500.50 (la fracción no se captura en el grupo 1).
const FIGURE = /(\d+(?:[\s.,]\d{3}(?!\d))*)([.,]\d{1,2}(?!\d))?/g;

const showsAmount = (text: string, amount: number) =>
  [...text.matchAll(FIGURE)].some(([, whole = "", fraction = ""]) => {
    const digits = whole.replace(/\D/g, "");
    return Number(`${digits}.${fraction.slice(1)}`) === amount;
  });

/** Cláusula con su número de orden dentro de su tipo. */
export type NumberedClause = Clause & { order: number };

export default function ClauseCard({
  clause,
  target,
  level,
}: {
  clause: NumberedClause;
  target: Target;
  level: 3 | 4;
}) {
  const reference = `${CLAUSE_TYPES[clause.clauseType]}, cláusula ${clause.order}`;
  const Heading = level === 3 ? "h3" : "h4";
  // Fila de una tabla con encabezados (p. ej. dentro y fuera de la red): columnas separadas.
  const row = tableRow(clause);
  const titled = row !== null || hasOwnTitle(clause);
  // En coaseguro no se muestran montos: la cifra sería un tope o de un copago; se lee en la cita.
  const coinsurance =
    clause.clauseType === "copay" && copayKind(clause) !== "copay";
  const amount =
    !row &&
    !coinsurance &&
    clause.amount !== null &&
    !showsAmount(titled ? clause.title : clause.quote, clause.amount)
      ? formatMoney(clause.amount, clause.currency)
      : null;

  return (
    <li className="clause-card">
      <Heading className={titled ? "clause-card__title" : "a11y-sr-only"}>
        {row
          ? keepAmounts(row.name)
          : titled
            ? keepAmounts(shownTitle(clause))
            : `${reference}, página ${clause.pageNumber}`}
      </Heading>
      {row ? (
        <>
          {row.values
            .filter(({ label }) => isGenericLabel(label))
            .map(({ value }, index) => (
              <p key={index}>{keepAmounts(value)}</p>
            ))}
          {row.values.some(({ label }) => !isGenericLabel(label)) && (
            <dl className="clause-card__columns">
              {row.values
                .filter(({ label }) => !isGenericLabel(label))
                .map(({ label, value }, index) => (
                  <div key={index}>
                    <dt>{label}</dt>
                    <dd>{keepAmounts(value)}</dd>
                  </div>
                ))}
            </dl>
          )}
          <details className="quote-details">
            <summary>
              Ver cita<span className="a11y-sr-only">: {reference}</span>
            </summary>
            <blockquote className="clause-card__quote">
              {keepAmounts(clause.quote)}
            </blockquote>
          </details>
        </>
      ) : (
        <blockquote className="clause-card__quote">
          {keepAmounts(clause.quote)}
        </blockquote>
      )}
      {amount && <p className="clause-card__amount">Monto: {amount}</p>}
      {clause.sectionRef && (
        <p className="clause-card__section">Sección: {clause.sectionRef}</p>
      )}
      <CitationStatus clause={clause} />
      <PageVerifier
        target={target}
        pageNumber={clause.pageNumber}
        quote={clause.quote}
        context={reference}
      />
    </li>
  );
}
