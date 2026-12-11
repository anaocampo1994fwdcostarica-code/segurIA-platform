// Una cláusula, una sola vez: texto, monto, sección, estado de la cita y verificación en página.
import type { Clause, Target } from "../../services/intelligenceService";
import { formatMoney } from "../../utils/format";
import { copayKind, hasOwnTitle, isVerified, shownTitle } from "./clauseGroups";
import { CLAUSE_TYPES } from "./labels";
import PageVerifier from "./PageVerifier";

// Cifras como 8 000 000, 8.000.000 o 1,500.50 (la fracción no se captura en el grupo 1).
const FIGURE = /(\d+(?:[\s.,]\d{3}(?!\d))*)([.,]\d{1,2}(?!\d))?/g;

const showsAmount = (text: string, amount: number) =>
  [...text.matchAll(FIGURE)].some(([, whole = "", fraction = ""]) => {
    const digits = whole.replace(/\D/g, "");
    return Number(`${digits}.${fraction.slice(1)}`) === amount;
  });

function QuoteStatus({ clause }: { clause: Clause }) {
  const verified = isVerified(clause);
  return (
    <p
      className={`clause-card__status clause-card__status--${verified ? "ok" : "warning"}`}
    >
      <span className="clause-card__icon" aria-hidden="true">
        {verified ? "✓" : "!"}
      </span>
      <span>
        {verified
          ? `Cita verificada · página ${clause.pageNumber}`
          : `No pudimos verificar esta cita contra el texto · página ${clause.pageNumber}. Compárela con su PDF.`}
      </span>
    </p>
  );
}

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
  const titled = hasOwnTitle(clause);
  // En coaseguro no se muestran montos: la cifra sería un tope o de un copago; se lee en la cita.
  const coinsurance =
    clause.clauseType === "copay" && copayKind(clause) !== "copay";
  const amount =
    !coinsurance &&
    clause.amount !== null &&
    !showsAmount(titled ? clause.title : clause.quote, clause.amount)
      ? formatMoney(clause.amount, clause.currency)
      : null;

  return (
    <li className="clause-card">
      <Heading className={titled ? "clause-card__title" : "a11y-sr-only"}>
        {titled
          ? shownTitle(clause)
          : `${reference}, página ${clause.pageNumber}`}
      </Heading>
      <blockquote className="clause-card__quote">{clause.quote}</blockquote>
      {amount && <p className="clause-card__amount">Monto: {amount}</p>}
      {clause.sectionRef && (
        <p className="clause-card__section">Sección: {clause.sectionRef}</p>
      )}
      <QuoteStatus clause={clause} />
      <PageVerifier
        target={target}
        pageNumber={clause.pageNumber}
        quote={clause.quote}
        context={reference}
      />
    </li>
  );
}
