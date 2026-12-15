// Orden y agrupación de las cláusulas extraídas. Solo presentación: no calcula ni infiere nada.
import type { Clause } from "../../services/intelligenceService";
import { dehyphenate } from "./quoteRange";

const normalize = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** Solo `true` cuenta: un campo ausente o con otro valor se trata como no verificada. */
export const isVerified = (clause: Clause) => clause.quoteVerified === true;

/**
 * Une las cláusulas idénticas (mismo tipo, página y cita). La advertencia nunca se oculta:
 * queda verificada solo si lo están todas las copias.
 */
export function uniqueClauses(clauses: Clause[]): Clause[] {
  const unique = new Map<string, Clause>();
  const conflicting = new Set<string>();
  for (const clause of clauses) {
    const key = [
      clause.clauseType,
      clause.pageNumber,
      normalize(clause.quote),
    ].join("|");
    const first = unique.get(key);
    if (!first) {
      unique.set(key, clause);
      continue;
    }
    // Si las copias traen montos distintos no se elige uno: queda en la cita.
    if (
      first.amount !== null &&
      clause.amount !== null &&
      (first.amount !== clause.amount || first.currency !== clause.currency)
    )
      conflicting.add(key);
    const money = first.amount !== null ? first : clause;
    unique.set(key, {
      ...first,
      // Se conserva el título que aporta algo que la cita no dice.
      title: hasOwnTitle(first) ? first.title : clause.title,
      sectionRef: first.sectionRef ?? clause.sectionRef,
      amount: money.amount,
      currency: money.currency,
      row: first.row ?? clause.row,
      quoteVerified: isVerified(first) && isVerified(clause),
    });
  }
  return [...unique].map(([key, clause]) =>
    conflicting.has(key) ? { ...clause, amount: null, currency: null } : clause,
  );
}

// Encabezados que no dicen qué es el valor: no se muestran como rótulo.
const GENERIC_LABEL = /^\s*(detalle|valor|descripci[oó]n)\s*$/i;
export const isGenericLabel = (label: string | null) =>
  GENERIC_LABEL.test(label ?? "");
const withoutGenericLabels = (title: string) =>
  title.replace(/([:;]\s+)(?:detalle|valor|descripci[oó]n):\s+/gi, "$1");

// Sin dos puntos ni espacios: «Concepto: valor» es lo mismo que «Concepto valor».
const loose = (value: string) =>
  normalize(dehyphenate(value)).replace(/[\s:]/g, "");

/** ¿El título dice algo que la cita no? Si la cita ya lo contiene, no se repite. */
export function hasOwnTitle({ title, quote }: Clause): boolean {
  const text = loose(withoutGenericLabels(title).replace(/(…|\.{3})$/, ""));
  return text !== "" && !loose(quote).includes(text);
}

/** El servidor corta los títulos a 200 caracteres: el corte se señala. */
export const shownTitle = ({ title }: Clause) => {
  const shown = withoutGenericLabels(title);
  return title.length >= 200 && !title.endsWith("…") ? `${shown}…` : shown;
};

// Decide el concepto de la fila («Copago por consulta»), no una mención suelta en sus condiciones.
const conceptOf = ({ title, quote }: Clause) => {
  const head = title.split(":")[0] ?? "";
  // Un título largo sin «:» es un recorte de la cita: puede faltarle el otro concepto.
  const cutOff = !title.includes(":") && title.length >= 78;
  return !cutOff && /coaseguro|copago/i.test(head) ? head : `${title} ${quote}`;
};

export type CopayKind = "coinsurance" | "copay" | "both";

/** Cada cláusula de pago compartido cae en un único apartado. */
export function copayKind(clause: Clause): CopayKind {
  const concept = conceptOf(clause);
  if (!/coaseguro/i.test(concept)) return "copay";
  return /copago/i.test(concept) ? "both" : "coinsurance";
}

const SUM_INSURED = /suma\s+(m[aá]xima|asegurada)/i;
// «Máximo anual…» solo cuenta si es el concepto de la fila, no una mención en otro beneficio.
const OVERALL_MAXIMUM =
  /^\s*((l[ií]mite|monto)\s+)?m[aá]ximo\s+(anual|vitalicio|por\s+(persona|asegurado|p[oó]liza))/i;
/** Cláusula de límite que nombra la suma máxima o asegurada de la póliza. */
export const namesSumInsured = ({ title, quote }: Clause) =>
  SUM_INSURED.test(`${title} ${quote}`) || OVERALL_MAXIMUM.test(title);

// Solo expresiones de saldo; «disponible hasta/para» describe un tope, no lo que queda.
const BALANCE =
  /(saldo\s+disponible(?!\s+(hasta|para))|(monto|suma|importe)\s+disponible\s+(a\s+la\s+fecha|actual|al\s+\d))[^.\n]{0,40}?(₡|CRC|US\$|USD)\s?\d/i;
/** Solo si el documento escribe literalmente un saldo disponible; nunca se calcula. */
export const statesAvailable = ({ quote }: Clause) => BALANCE.test(quote);
