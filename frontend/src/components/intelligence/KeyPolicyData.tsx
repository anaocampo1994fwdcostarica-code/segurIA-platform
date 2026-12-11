// Datos clave de la póliza: solo reordena las cláusulas extraídas. No calcula ni infiere nada.
import { Alert, Badge, Card } from "../design-system";
import type { Analysis, Clause } from "../../services/intelligenceService";
import { formatMoney } from "../../utils/format";
import { notFoundText } from "./labels";
import QuoteDetails from "./QuoteDetails";

/** A partir de más elementos, la lista se puede plegar. */
const COLLAPSE_OVER = 8;
const LIMIT_IN_TITLE = /hasta|por año|por evento|por parto|consultas|sesiones/i;
// Cifras como 8 000 000, 8.000.000 o 1,500.50 (la fracción no se captura en el grupo 1).
const FIGURE = /(\d+(?:[\s.,]\d{3}(?!\d))*)([.,]\d{1,2}(?!\d))?/g;

// Decide el concepto de la fila («Copago por consulta»), no una mención suelta en sus condiciones.
const conceptOf = (clause: Clause) => {
  const head = clause.title.split(":")[0] ?? "";
  return /coaseguro|copago/i.test(head)
    ? head
    : `${clause.title} ${clause.quote}`;
};
const isCoinsurance = (clause: Clause) => /coaseguro/i.test(conceptOf(clause));

const titleShowsAmount = (title: string, amount: number) =>
  [...title.matchAll(FIGURE)].some(([, whole = "", fraction = ""]) => {
    const digits = whole.replace(/\D/g, "");
    return Number(`${digits}.${fraction.slice(1)}`) === amount;
  });

interface Group {
  title: string;
  items: Clause[];
  note?: string;
  /** Nombre en plural para el control que pliega listas largas. */
  noun?: string;
  open?: boolean;
  /** Coberturas con tope: se listan aparte, solo con título y página. */
  benefitLimits?: Clause[];
}

function groups(clauses: Clause[]): Group[] {
  const of = (...types: Clause["clauseType"][]) =>
    clauses.filter((clause) => types.includes(clause.clauseType));
  // Si el concepto nombra ambos, la cláusula aparece en los dos apartados.
  const copays = of("copay").filter(
    (clause) => !isCoinsurance(clause) || /copago/i.test(conceptOf(clause)),
  );
  return [
    { title: "Beneficios", items: of("coverage"), noun: "beneficios" },
    // Sin montos: una cifra aquí sería un tope o pertenecería a un copago; se lee en la cita.
    {
      title: "Coaseguro",
      items: of("copay")
        .filter(isCoinsurance)
        .map((clause) => ({ ...clause, amount: null })),
    },
    // El copago no es un apartado fijo: solo aparece si el documento lo trae.
    ...(copays.length > 0 ? [{ title: "Copago", items: copays }] : []),
    { title: "Deducible", items: of("deductible") },
    {
      title: "Límites y disponible",
      items: of("limit"),
      note: "El límite es el tope escrito en el documento; no indica cuánto le queda disponible.",
      benefitLimits: of("coverage").filter(
        (clause) => clause.amount !== null || LIMIT_IN_TITLE.test(clause.title),
      ),
    },
    {
      title: "Exclusiones",
      items: of("exclusion"),
      noun: "exclusiones",
      open: true,
    },
    {
      title: "Requisitos y plazos",
      items: of("requirement", "waiting_period"),
      noun: "requisitos y plazos",
    },
  ];
}

function ClauseItems({ items }: { items: Clause[] }) {
  return (
    <ul className="key-data__list">
      {items.map((clause) => (
        <li key={clause.id}>
          <strong>{clause.title}</strong>
          {!clause.confirmed && <Badge tone="warning">Sin confirmar</Badge>}
          {clause.amount !== null &&
            !titleShowsAmount(clause.title, clause.amount) && (
              <p>Monto: {formatMoney(clause.amount, clause.currency)}</p>
            )}
          <QuoteDetails
            pageNumber={clause.pageNumber}
            quote={clause.quote}
            context={clause.title}
          />
        </li>
      ))}
    </ul>
  );
}

function GroupBody({ group, empty }: { group: Group; empty: string }) {
  const { items, noun, open, benefitLimits = [] } = group;
  if (items.length === 0 && benefitLimits.length === 0)
    return <p className="key-data__empty">{empty}</p>;
  return (
    <>
      {noun && items.length > COLLAPSE_OVER ? (
        <details className="key-data__more" open={open}>
          <summary>
            {items.length} {noun}
          </summary>
          <ClauseItems items={items} />
        </details>
      ) : (
        items.length > 0 && <ClauseItems items={items} />
      )}
      {benefitLimits.length > 0 && (
        <>
          <h4>Límites por beneficio</h4>
          <ul className="key-data__list">
            {benefitLimits.map((clause) => (
              <li key={clause.id}>
                <span>{clause.title}</span>
                <span className="ds-note">Página {clause.pageNumber}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function KeyPolicyData({ analysis }: { analysis: Analysis }) {
  const { status, clauses, mode, processing } = analysis;
  if (status !== "needs_review" && status !== "succeeded") return null;
  const empty = notFoundText(processing);

  return (
    <Card aria-labelledby="key-data-title">
      <h2 id="key-data-title">Datos clave de su póliza</h2>
      {mode === "simulated" && (
        <Alert tone="warning">
          Leído sin modelo de IA: puede faltar información que esté redactada de
          otra forma. Verifíquelo en su póliza.
        </Alert>
      )}
      <p className="ds-note">
        «No encontrado» se refiere a lo que identificó el análisis; verifíquelo
        en su póliza.
      </p>
      <div className="key-data">
        {groups(clauses).map((group) => (
          <div key={group.title} className="key-data__group">
            <h3>{group.title}</h3>
            {group.note && <p className="ds-note">{group.note}</p>}
            <GroupBody group={group} empty={empty} />
          </div>
        ))}
      </div>
    </Card>
  );
}
