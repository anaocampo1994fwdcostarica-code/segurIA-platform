// Resumen sin modelo de IA: frases fijas con conteos y valores copiados del documento.
// No calcula montos, no interpreta ni afirma cobertura.
import { Card } from "../design-system";
import type { Analysis, Clause } from "../../services/intelligenceService";
import { keepAmounts } from "../../utils/format";
import { tableRow } from "./benefitRows";
import { isGenericLabel, isVerified, namesSumInsured } from "./clauseGroups";

const MAX_SENTENCES = 5;
const MAX_COPIED = 200;
// Texto del PDF dirigido al asistente: se ve como cita, nunca como explicación al asegurado.
const ADDRESSES_ASSISTANT =
  /ignor[ea]\w* (sus|las|todas)|prompt del sistema|\basistente:/i;

function literal(clause: Clause) {
  const row = tableRow(clause);
  return row
    ? `${row.name}: ${row.values
        .map(({ label, value }) =>
          isGenericLabel(label) ? value : `${label}: ${value}`,
        )
        .join("; ")}`
    : clause.quote;
}

/** Solo se copia una cita verificada que quepa entera: nunca una frase cortada. */
function copied(concept: string, clauses: Clause[]) {
  const clause = clauses.find(
    (item) =>
      isVerified(item) &&
      literal(item).length <= MAX_COPIED &&
      !ADDRESSES_ASSISTANT.test(item.quote),
  );
  return clause
    ? `${concept}, tal como aparece: «${literal(clause)}» (página ${clause.pageNumber}).`
    : null;
}

const counted = (count: number, one: string, many: string) =>
  count ? `${count} ${count === 1 ? one : many}` : null;

const listed = (intro: string, parts: Array<string | null>, end = ".") => {
  const present = parts.filter(Boolean);
  return present.length ? `${intro} ${present.join(" y ")}${end}` : null;
};

function sentences({ documentData }: Analysis, clauses: Clause[]) {
  const of = (type: Clause["clauseType"]) =>
    clauses.filter((clause) => clause.clauseType === type);
  const { insurer, product } = documentData ?? {};
  const identity = [
    product && `producto «${product.value}» (página ${product.pageNumber})`,
    insurer && `aseguradora ${insurer.value} (página ${insurer.pageNumber})`,
  ].filter(Boolean);
  return [
    identity.length ? `En el documento figura: ${identity.join("; ")}.` : null,
    copied("Suma máxima", of("limit").filter(namesSumInsured)),
    copied("Deducible", of("deductible")),
    listed("En la lectura se identificaron:", [
      counted(of("coverage").length, "beneficio", "beneficios"),
      counted(of("exclusion").length, "exclusión", "exclusiones"),
    ]),
    listed(
      "Antes de usar su seguro, lea lo identificado:",
      [
        counted(
          of("waiting_period").length,
          "período de espera",
          "períodos de espera",
        ),
        counted(of("requirement").length, "requisito", "requisitos"),
      ],
      ".",
    ),
  ]
    .filter((sentence): sentence is string => sentence !== null)
    .slice(0, MAX_SENTENCES);
}

export default function SimpleSummary({
  analysis,
  clauses,
}: {
  analysis: Analysis;
  /** Cláusulas ya sin duplicados. */
  clauses: Clause[];
}) {
  const text = sentences(analysis, clauses);
  if (text.length === 0) return null;
  return (
    <Card aria-labelledby="analysis-summary-title">
      <h2 id="analysis-summary-title">En palabras sencillas</h2>
      <ul className="report-summary">
        {text.map((sentence) => (
          <li key={sentence}>{keepAmounts(sentence)}</li>
        ))}
      </ul>
    </Card>
  );
}
