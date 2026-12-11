// Contenido del análisis: cada cláusula aparece una sola vez, agrupada y ordenada.
// Solo reordena lo extraído; no calcula ni infiere nada.
import type { ReactNode } from "react";
import { Alert, Card } from "../design-system";
import type {
  Analysis,
  Clause,
  Target,
} from "../../services/intelligenceService";
import type { NumberedClause } from "./ClauseCard";
import ClauseGroup from "./ClauseGroup";
import { copayKind, maximumFirst, uniqueClauses } from "./clauseGroups";
import { notFoundText } from "./labels";

export const DETAIL_HEADING_ID = "key-data-title";

function numbered(clauses: Clause[]): NumberedClause[] {
  const counts = new Map<Clause["clauseType"], number>();
  return clauses.map((clause) => {
    const order = (counts.get(clause.clauseType) ?? 0) + 1;
    counts.set(clause.clauseType, order);
    return { ...clause, order };
  });
}

function amountGroups(clauses: NumberedClause[]) {
  const of = (type: Clause["clauseType"]) =>
    clauses.filter((clause) => clause.clauseType === type);
  const shared = (kind: ReturnType<typeof copayKind>) =>
    of("copay").filter((clause) => copayKind(clause) === kind);
  const both = shared("both");
  const groups = [
    {
      title: "Suma máxima y límites",
      items: maximumFirst(of("limit")),
      note: "El límite es el tope escrito en el documento; no indica cuánto le queda disponible.",
    },
    { title: "Deducible", items: of("deductible") },
    { title: "Coaseguro", items: shared("coinsurance") },
    { title: "Copagos", items: shared("copay") },
  ];
  if (both.length === 0) return groups;
  // Con una cláusula que nombra ambos, no se afirma que el otro «no se encontró».
  return [
    ...groups.filter(
      ({ title, items }) =>
        items.length > 0 || (title !== "Coaseguro" && title !== "Copagos"),
    ),
    { title: "Coaseguro y copago", items: both },
  ];
}

const SECTIONS = [
  { id: "benefits", title: "Beneficios", types: ["coverage"] },
  { id: "exclusions", title: "Exclusiones", types: ["exclusion"], open: true },
  {
    id: "requirements",
    title: "Requisitos y plazos",
    types: ["requirement", "waiting_period"],
  },
];

export default function KeyPolicyData({
  analysis,
  target,
  children,
}: {
  analysis: Analysis;
  target: Target;
  /** Se muestra a continuación del resumen de montos. */
  children?: ReactNode;
}) {
  const { status, mode, processing } = analysis;
  const clauses = numbered(uniqueClauses(analysis.clauses));
  const hasResult =
    status === "needs_review" ||
    status === "succeeded" ||
    (status !== "not_started" && clauses.length > 0);
  if (!hasResult) return <>{children}</>;
  const empty = notFoundText(processing);

  return (
    <>
      <Card aria-labelledby={DETAIL_HEADING_ID}>
        <h2 id={DETAIL_HEADING_ID} className="review-target" tabIndex={-1}>
          Resumen claro de montos y límites
        </h2>
        {mode === "simulated" && (
          <Alert tone="warning">
            Leído sin modelo de IA: puede faltar información que esté redactada
            de otra forma. Verifíquelo en su póliza.
          </Alert>
        )}
        <p className="ds-note">
          «No encontrado» se refiere a lo que identificó el análisis;
          verifíquelo en su póliza.
        </p>
        <div className="key-data">
          {amountGroups(clauses).map(({ title, items, note }) => (
            <div key={title} className="key-data__group">
              <h3>{title}</h3>
              {note && <p className="ds-note">{note}</p>}
              <ClauseGroup
                items={items}
                target={target}
                level={4}
                empty={empty}
              />
            </div>
          ))}
        </div>
      </Card>

      {children}

      {SECTIONS.map(({ id, title, types, open }) => (
        <Card key={id} aria-labelledby={`analysis-${id}-title`}>
          <h2 id={`analysis-${id}-title`}>{title}</h2>
          <ClauseGroup
            items={clauses.filter((clause) =>
              types.includes(clause.clauseType),
            )}
            target={target}
            level={3}
            empty={empty}
            noun={title.toLowerCase()}
            // No se confirma lo que no se ve: en revisión todo empieza abierto.
            open={open || status === "needs_review"}
          />
        </Card>
      ))}
    </>
  );
}
